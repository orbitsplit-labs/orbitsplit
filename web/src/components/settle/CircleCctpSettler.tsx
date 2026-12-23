"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import {
  ORBITSPLIT_CONFIG,
  evmExplorerTxUrl,
  explorerTxUrl,
  formatTokenAmount,
  getTokenMeta,
  parseTokenAmount,
  shortenAddress,
} from "@/lib/config";
import {
  type DebtTransferData,
  type GroupData,
  type SettlementReceiptData,
  fetchAllGroups,
  fetchGroupReceipts,
  fetchSettlementPlan,
  isExternalRefUsed,
  recordSettlementReceipt,
} from "@/lib/settlement-client";
import {
  type CctpFeeTier,
  type CctpSpeedMode,
  type EvmUsdcAccountState,
  approveBaseSepoliaUsdc,
  burnUsdcForStellar,
  calculateCctpBurnAmounts,
  encodeStellarForwarderHookData,
  fetchBaseSepoliaUsdcState,
  fetchCctpFees,
  microUsdcToStellarStroops,
  pollCctpAttestation,
  relayMintAndForwardOnStellar,
  stellarContractToBytes32,
  stellarStroopsToMicroUsdc,
} from "@/lib/cctp-client";

type CctpExecStep =
  | "idle"
  | "approving"
  | "burning"
  | "polling"
  | "minting"
  | "recording"
  | "done";

interface CircleCctpSettlerProps {
  onSwitchToSwap?: () => void;
}

export function CircleCctpSettler({ onSwitchToSwap }: CircleCctpSettlerProps) {
  const searchParams = useSearchParams();
  const {
    evm,
    stellar,
    openModal,
    switchEvmToBaseSepolia,
    signStellarTransaction,
  } = useWallets();

  const qpGroupId = searchParams.get("groupId");
  const qpDebtor = searchParams.get("debtor");
  const qpCreditor = searchParams.get("creditor");
  const qpAmount = searchParams.get("amount");

  const [groups, setGroups] = useState<GroupData[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [plan, setPlan] = useState<DebtTransferData[]>([]);
  const [receipts, setReceipts] = useState<SettlementReceiptData[]>([]);
  const [selectedTransferKey, setSelectedTransferKey] = useState<string>("");

  const [loadingGroups, setLoadingGroups] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState(false);

  const [feeTiers, setFeeTiers] = useState<CctpFeeTier[]>([]);
  const [evmUsdc, setEvmUsdc] = useState<EvmUsdcAccountState | null>(null);
  const [loadingEvmUsdc, setLoadingEvmUsdc] = useState(false);

  const [speedMode, setSpeedMode] = useState<CctpSpeedMode>("fast");
  const [amountInput, setAmountInput] = useState<string>("");
  const [showPayload, setShowPayload] = useState(false);
  const [showResume, setShowResume] = useState(false);
  const [resumeTxInput, setResumeTxInput] = useState("");

  const [step, setStep] = useState<CctpExecStep>("idle");
  const [pollStatus, setPollStatus] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const [burnTxHash, setBurnTxHash] = useState<string | null>(null);
  const [attestationData, setAttestationData] = useState<{
    message: `0x${string}`;
    attestation: `0x${string}`;
  } | null>(null);
  const [mintTxHash, setMintTxHash] = useState<string | null>(null);
  const [receiptResult, setReceiptResult] = useState<{
    txHash: string;
    receiptId: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadInitial = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const [gList, fees] = await Promise.all([
        fetchAllGroups(),
        fetchCctpFees(),
      ]);
      setFeeTiers(fees);
      const ordered = [...gList].reverse();
      setGroups(ordered);

      const requestedId = qpGroupId ? Number(qpGroupId) : NaN;
      if (
        Number.isInteger(requestedId) &&
        ordered.some((g) => g.id === requestedId)
      ) {
        setSelectedGroupId(requestedId);
      } else {
        const firstUsdc = ordered.find(
          (g) => g.settlementToken === ORBITSPLIT_CONFIG.stellarUsdcContractId
        );
        if (firstUsdc) {
          setSelectedGroupId(firstUsdc.id);
        } else if (ordered.length > 0) {
          setSelectedGroupId(ordered[0].id);
        }
      }
    } finally {
      setLoadingGroups(false);
    }
  }, [qpGroupId]);

  const loadEvmState = useCallback(async () => {
    if (!evm.connected || !evm.address || !evm.isExpectedChain) {
      setEvmUsdc(null);
      return;
    }
    setLoadingEvmUsdc(true);
    try {
      const state = await fetchBaseSepoliaUsdcState(
        evm.address as `0x${string}`
      );
      setEvmUsdc(state);
    } catch {
      setEvmUsdc(null);
    } finally {
      setLoadingEvmUsdc(false);
    }
  }, [evm.connected, evm.address, evm.isExpectedChain]);

  const loadGroupState = useCallback(
    async (groupId: number) => {
      setLoadingPlan(true);
      try {
        const [debtPlan, recList] = await Promise.all([
          fetchSettlementPlan(groupId),
          fetchGroupReceipts(groupId),
        ]);
        setPlan(debtPlan);
        setReceipts(recList);

        const matchingQp =
          qpDebtor && qpCreditor
            ? debtPlan.find(
                (t) => t.debtor === qpDebtor && t.creditor === qpCreditor
              )
            : undefined;
        const preferred =
          matchingQp ??
          (stellar.address
            ? debtPlan.find((t) => t.debtor === stellar.address)
            : undefined) ??
          debtPlan[0];

        if (preferred) {
          setSelectedTransferKey(`${preferred.debtor}-${preferred.creditor}`);
          let initialStroops = preferred.amount;
          if (matchingQp && qpAmount) {
            try {
              const qpBig = BigInt(qpAmount);
              if (qpBig > BigInt(0) && qpBig <= preferred.amount) {
                initialStroops = qpBig;
              }
            } catch {
              // ignore invalid query amount
            }
          }
          // Truncate to 6 decimals so CCTP EVM burn matches exact Stellar stroops
          const micro = initialStroops / BigInt(10);
          setAmountInput(
            micro > BigInt(0) ? formatTokenAmount(micro, 6) : "0"
          );
        } else {
          setSelectedTransferKey("");
          setAmountInput("");
        }
      } finally {
        setLoadingPlan(false);
      }
    },
    [qpAmount, qpCreditor, qpDebtor, stellar.address]
  );

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    void loadEvmState();
  }, [loadEvmState]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  const isUsdcGroup =
    selectedGroup?.settlementToken === ORBITSPLIT_CONFIG.stellarUsdcContractId;

  const usdcGroups = useMemo(
    () =>
      groups.filter(
        (g) => g.settlementToken === ORBITSPLIT_CONFIG.stellarUsdcContractId
      ),
    [groups]
  );

  useEffect(() => {
    if (!selectedGroup) return;
    setBurnTxHash(null);
    setAttestationData(null);
    setMintTxHash(null);
    setReceiptResult(null);
    setError(null);
    setStep("idle");
    void loadGroupState(selectedGroup.id);
  }, [selectedGroup, loadGroupState]);

  const selectedTransfer = useMemo(
    () =>
      plan.find((t) => `${t.debtor}-${t.creditor}` === selectedTransferKey) ??
      null,
    [plan, selectedTransferKey]
  );

  let targetMicroUsdc: bigint | null = null;
  let targetStroops: bigint | null = null;
  let amountError: string | null = null;

  if (selectedTransfer && amountInput.trim()) {
    try {
      const micro = parseTokenAmount(amountInput, 6);
      const stroops = microUsdcToStellarStroops(micro);
      if (stroops > selectedTransfer.amount) {
        amountError = `Exceeds owed debt (${formatTokenAmount(
          selectedTransfer.amount,
          7
        )} USDC).`;
      } else {
        targetMicroUsdc = micro;
        targetStroops = stroops;
      }
    } catch (err) {
      amountError = err instanceof Error ? err.message : "Invalid amount.";
    }
  }

  const burnCalc = useMemo(() => {
    if (!targetMicroUsdc) return null;
    return calculateCctpBurnAmounts(targetMicroUsdc, speedMode, feeTiers);
  }, [targetMicroUsdc, speedMode, feeTiers]);

  const payloadPreview = useMemo(() => {
    if (!selectedTransfer) return null;
    try {
      return {
        mintRecipientBytes32: stellarContractToBytes32(
          ORBITSPLIT_CONFIG.stellarCctpForwarder
        ),
        hookData: encodeStellarForwarderHookData(selectedTransfer.creditor),
      };
    } catch {
      return null;
    }
  }, [selectedTransfer]);

  const hasSufficientEvmUsdc =
    !burnCalc || !evmUsdc || evmUsdc.balanceMicroUsdc >= burnCalc.totalBurnMicroUsdc;

  const needsApproval =
    Boolean(burnCalc) &&
    Boolean(evmUsdc) &&
    (evmUsdc?.allowanceMicroUsdc ?? BigInt(0)) <
      (burnCalc?.totalBurnMicroUsdc ?? BigInt(0));

  const canSignReceipt =
    Boolean(stellar.connected) &&
    Boolean(stellar.address) &&
    Boolean(selectedTransfer) &&
    Boolean(selectedGroup) &&
    (stellar.address === selectedTransfer?.debtor ||
      stellar.address === selectedGroup?.creator);

  function resetProgress() {
    abortRef.current?.abort();
    setBurnTxHash(null);
    setAttestationData(null);
    setMintTxHash(null);
    setReceiptResult(null);
    setPollStatus("");
    setError(null);
    setStep("idle");
  }

  function handleResumeFromTx() {
    setError(null);
    const trimmed = resumeTxInput.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(trimmed)) {
      setError("Enter a valid 0x-prefixed 64-hex Base Sepolia tx hash.");
      return;
    }
    setBurnTxHash(trimmed);
    setAttestationData(null);
    setMintTxHash(null);
    setReceiptResult(null);
    setShowResume(false);
  }

  async function handleExecuteCctp() {
    setError(null);

    if (!selectedGroup || !selectedTransfer || !targetStroops || !burnCalc) {
      setError("Select a USDC group debt and valid amount first.");
      return;
    }
    if (!isUsdcGroup) {
      setError("Circle CCTP natively settles Stellar USDC groups.");
      return;
    }

    if (!burnTxHash) {
      if (!evm.connected || !evm.address) {
        openModal();
        return;
      }
      if (!evm.isExpectedChain) {
        await switchEvmToBaseSepolia();
        return;
      }
      if (!hasSufficientEvmUsdc) {
        setError("Insufficient Base Sepolia USDC balance for burn + fee.");
        return;
      }
    }

    if (!stellar.connected || !stellar.address) {
      openModal();
      return;
    }
    if (!canSignReceipt) {
      setError(
        `Connect the debtor (${shortenAddress(
          selectedTransfer.debtor,
          4
        )}) or group creator (${shortenAddress(
          selectedGroup.creator,
          4
        )}) Stellar wallet to record the receipt.`
      );
      return;
    }

    try {
      let activeBurnHash = burnTxHash;

      // Step 1 & 2: Approve (if needed) and depositForBurnWithHook on Base Sepolia
      if (!activeBurnHash) {
        const owner = evm.address as `0x${string}`;
        const freshState = await fetchBaseSepoliaUsdcState(owner);
        setEvmUsdc(freshState);

        if (freshState.allowanceMicroUsdc < burnCalc.totalBurnMicroUsdc) {
          setStep("approving");
          await approveBaseSepoliaUsdc(owner, burnCalc.totalBurnMicroUsdc);
          await loadEvmState();
        }

        setStep("burning");
        const burnRes = await burnUsdcForStellar({
          owner,
          creditorStellarAddress: selectedTransfer.creditor,
          burnAmountMicroUsdc: burnCalc.totalBurnMicroUsdc,
          maxFeeMicroUsdc: burnCalc.maxFeeMicroUsdc,
          minFinalityThreshold: burnCalc.minFinalityThreshold,
        });
        activeBurnHash = burnRes.txHash;
        setBurnTxHash(activeBurnHash);
        void loadEvmState();
      }

      // Check replay protection before relaying/recording
      const alreadyRecorded = await isExternalRefUsed(activeBurnHash);
      if (alreadyRecorded) {
        throw new Error(
          `Base Sepolia burn ${shortenAddress(
            activeBurnHash,
            6
          )} has already been recorded on-chain.`
        );
      }

      // Step 3a: Poll Circle Iris V2 Attestation
      let activeAttestation = attestationData;
      if (!activeAttestation) {
        setStep("polling");
        setPollStatus("Waiting for Circle Iris V2 indexing...");
        abortRef.current = new AbortController();
        const att = await pollCctpAttestation(activeBurnHash, {
          signal: abortRef.current.signal,
          onUpdate: (status, attempt) => {
            setPollStatus(`Iris status: ${status} (poll #${attempt})`);
          },
        });
        activeAttestation = {
          message: att.message,
          attestation: att.attestation,
        };
        setAttestationData(activeAttestation);
      }

      // Step 3b: Relay CctpForwarder.mint_and_forward on Stellar Testnet
      let activeMintHash = mintTxHash;
      if (!activeMintHash) {
        setStep("minting");
        const mintRes = await relayMintAndForwardOnStellar(
          {
            caller: stellar.address,
            messageHex: activeAttestation.message,
            attestationHex: activeAttestation.attestation,
          },
          signStellarTransaction
        );
        activeMintHash = mintRes.txHash;
        setMintTxHash(activeMintHash);
      }

      // Step 4: Record CircleCctp receipt on OrbitSplit settlement contract
      setStep("recording");
      const recRes = await recordSettlementReceipt(
        {
          caller: stellar.address,
          groupId: selectedGroup.id,
          debtor: selectedTransfer.debtor,
          creditor: selectedTransfer.creditor,
          amount: targetStroops,
          source: "CircleCctp",
          externalRef: activeBurnHash,
        },
        signStellarTransaction
      );

      setReceiptResult({
        txHash: recRes.txHash,
        receiptId: recRes.value,
      });
      setStep("done");
      await loadGroupState(selectedGroup.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Circle CCTP settlement failed."
      );
      setStep("idle");
    }
  }

  const busy = step !== "idle" && step !== "done";

  return (
    <div className="space-y-6">
      {/* Dual Wallet Readiness Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Globe className="h-4 w-4 text-cyan-400" />
              Source: Base Sepolia (Domain {ORBITSPLIT_CONFIG.evmCctpDomain})
            </div>
            {evm.connected && evm.address ? (
              <span className="font-mono text-xs text-cyan-300">
                {shortenAddress(evm.address, 5)}
              </span>
            ) : (
              <button
                type="button"
                onClick={openModal}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                Connect MetaMask EVM
              </button>
            )}
          </div>
          {evm.connected && !evm.isExpectedChain ? (
            <button
              type="button"
              onClick={() => void switchEvmToBaseSepolia()}
              className="mt-2.5 w-full rounded-lg border border-amber-500/40 bg-amber-500/10 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
            >
              Switch MetaMask to Base Sepolia (84532)
            </button>
          ) : evm.connected && evmUsdc ? (
            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
              <span>
                USDC Balance:{" "}
                <strong className="font-mono text-white">
                  {formatTokenAmount(evmUsdc.balanceMicroUsdc, 6)} USDC
                </strong>
              </span>
              <span>
                Allowance:{" "}
                <strong className="font-mono text-slate-200">
                  {formatTokenAmount(evmUsdc.allowanceMicroUsdc, 6)}
                </strong>
              </span>
            </div>
          ) : loadingEvmUsdc ? (
            <p className="mt-2 text-xs text-slate-400">
              Reading Base Sepolia USDC balance...
            </p>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              Connect MetaMask on Base Sepolia to burn USDC.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Wallet className="h-4 w-4 text-indigo-400" />
              Destination: Stellar Testnet (Domain{" "}
              {ORBITSPLIT_CONFIG.stellarCctpDomain})
            </div>
            {stellar.connected && stellar.address ? (
              <span className="font-mono text-xs text-emerald-300">
                {shortenAddress(stellar.address, 5)}
              </span>
            ) : (
              <button
                type="button"
                onClick={openModal}
                className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
              >
                Connect Stellar Wallet
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Used to relay{" "}
            <code className="text-slate-200">CctpForwarder.mint_and_forward</code>{" "}
            and record the <code className="text-slate-200">CircleCctp</code>{" "}
            receipt.
          </p>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Group & Debt */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                1. Select USDC Group &amp; Debt
              </h2>
              <button
                type="button"
                onClick={() => void loadInitial()}
                disabled={loadingGroups}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingGroups ? "animate-spin" : ""}`}
                />
                Reload
              </button>
            </div>

            {loadingGroups ? (
              <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                Loading groups...
              </div>
            ) : groups.length === 0 ? (
              <p className="text-xs text-slate-400">
                No groups found on-chain yet.
              </p>
            ) : (
              <>
                <select
                  value={selectedGroupId ?? ""}
                  onChange={(e) => setSelectedGroupId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      #{g.id} {g.name} ({getTokenMeta(g.settlementToken).symbol})
                    </option>
                  ))}
                </select>

                {selectedGroup && !isUsdcGroup && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-2">
                    <p>
                      Group #{selectedGroup.id} settles in{" "}
                      <strong>
                        {getTokenMeta(selectedGroup.settlementToken).symbol}
                      </strong>
                      . Circle CCTP natively mints Stellar{" "}
                      <strong>USDC</strong>.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {usdcGroups.map((ug) => (
                        <button
                          key={ug.id}
                          type="button"
                          onClick={() => setSelectedGroupId(ug.id)}
                          className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
                        >
                          Switch to #{ug.id} {ug.name}
                        </button>
                      ))}
                      {onSwitchToSwap && (
                        <button
                          type="button"
                          onClick={onSwitchToSwap}
                          className="rounded-lg border border-amber-400/40 px-2.5 py-1 font-medium text-amber-100 hover:bg-amber-500/20"
                        >
                          Use Stellar Swap Rail
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {loadingPlan ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    Loading net-debt plan...
                  </div>
                ) : plan.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    No outstanding debts in this group.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {plan.map((t) => {
                      const key = `${t.debtor}-${t.creditor}`;
                      const active = key === selectedTransferKey;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setSelectedTransferKey(key);
                            const micro = t.amount / BigInt(10);
                            setAmountInput(
                              micro > BigInt(0)
                                ? formatTokenAmount(micro, 6)
                                : "0"
                            );
                            resetProgress();
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-500/10"
                              : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-mono text-xs">
                            <span className="text-rose-300">
                              {shortenAddress(t.debtor, 4)}
                            </span>
                            <ArrowRight className="h-3 w-3 text-slate-500" />
                            <span className="text-emerald-300">
                              {shortenAddress(t.creditor, 4)}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-xs font-semibold text-white">
                            {formatTokenAmount(t.amount, 7)}{" "}
                            {getTokenMeta(selectedGroup?.settlementToken ?? "").symbol}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedTransfer && isUsdcGroup && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-300">
                        Creditor Receives (USDC, max 6 decimals)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const micro = selectedTransfer.amount / BigInt(10);
                          setAmountInput(formatTokenAmount(micro, 6));
                        }}
                        className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                      >
                        Max
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white focus:border-indigo-500 focus:outline-none"
                    />
                    {amountError && (
                      <p className="mt-1.5 text-xs text-rose-400">
                        {amountError}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {receipts.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Recent Group Receipts ({receipts.length})
              </h3>
              {receipts.slice(0, 3).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">
                      {r.source}
                    </span>
                  </div>
                  <span className="font-mono text-white">
                    {formatTokenAmount(r.amount, 7)} USDC
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Speed, Payload, 4-Step Execution */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                2. Circle CCTP V2 Route &amp; Execution
              </h2>
              {burnTxHash && !receiptResult && (
                <button
                  type="button"
                  onClick={resetProgress}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Reset Flow
                </button>
              )}
            </div>

            {/* Speed Mode */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={Boolean(burnTxHash)}
                onClick={() => setSpeedMode("fast")}
                className={`rounded-xl border p-3.5 text-left transition disabled:opacity-60 ${
                  speedMode === "fast"
                    ? "border-indigo-500 bg-indigo-500/15"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white text-xs">
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                    Fast Transfer
                  </span>
                  <span className="font-mono text-[11px] text-indigo-300">
                    ~{feeTiers.find((f) => f.finalityThreshold <= 1000)?.minimumFee ?? 1.3} bps
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Attests in seconds (threshold 1000).
                </p>
              </button>

              <button
                type="button"
                disabled={Boolean(burnTxHash)}
                onClick={() => setSpeedMode("standard")}
                className={`rounded-xl border p-3.5 text-left transition disabled:opacity-60 ${
                  speedMode === "standard"
                    ? "border-indigo-500 bg-indigo-500/15"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white text-xs">
                    Standard Finality
                  </span>
                  <span className="font-mono text-[11px] text-emerald-300">
                    0 bps fee
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Full Base Sepolia finality (threshold 2000).
                </p>
              </button>
            </div>

            {/* Burn & Delivery Breakdown */}
            {burnCalc && selectedTransfer && isUsdcGroup && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="block text-slate-400">
                      Burn on Base Sepolia
                    </span>
                    <span className="mt-0.5 block font-mono text-sm font-semibold text-white">
                      {formatTokenAmount(burnCalc.totalBurnMicroUsdc, 6)} USDC
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400">
                      Max Fast Fee
                    </span>
                    <span className="mt-0.5 block font-mono text-sm font-semibold text-cyan-300">
                      {formatTokenAmount(burnCalc.maxFeeMicroUsdc, 6)} USDC
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400">
                      Delivered on Stellar
                    </span>
                    <span className="mt-0.5 block font-mono text-sm font-semibold text-emerald-300">
                      {formatTokenAmount(targetStroops ?? BigInt(0), 7)} USDC
                    </span>
                  </div>
                </div>

                <div className="border-t border-slate-800 pt-2.5 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Forwarder:{" "}
                    <code className="text-slate-200">
                      {shortenAddress(ORBITSPLIT_CONFIG.stellarCctpForwarder, 6)}
                    </code>{" "}
                    &rarr; Creditor:{" "}
                    <code className="text-emerald-300">
                      {shortenAddress(selectedTransfer.creditor, 6)}
                    </code>
                  </span>
                  {payloadPreview && (
                    <button
                      type="button"
                      onClick={() => setShowPayload((v) => !v)}
                      className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
                    >
                      Inspect CCTP Payload
                      {showPayload ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>

                {showPayload && payloadPreview && (
                  <div className="space-y-1.5 rounded-lg bg-slate-900 p-3 font-mono text-[10px] text-slate-300 break-all">
                    <div>
                      <span className="text-slate-500">mintRecipient (bytes32): </span>
                      {payloadPreview.mintRecipientBytes32}
                    </div>
                    <div>
                      <span className="text-slate-500">hookData (88B): </span>
                      {payloadPreview.hookData}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Resume from Existing Burn Tx */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <button
                type="button"
                onClick={() => setShowResume((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-slate-300 hover:text-white"
              >
                <span>Resume from an existing Base Sepolia burn tx</span>
                {showResume ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              {showResume && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={resumeTxInput}
                    onChange={(e) => setResumeTxInput(e.target.value)}
                    placeholder="0x... Base Sepolia depositForBurnWithHook tx hash"
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleResumeFromTx}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Attach Tx
                  </button>
                </div>
              )}
            </div>

            {/* 4-Step Live Progress */}
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div
                className={`rounded-xl border p-2.5 ${
                  step === "approving"
                    ? "border-indigo-500 bg-indigo-500/15 text-white"
                    : burnTxHash || !needsApproval
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-800 bg-slate-950/60 text-slate-400"
                }`}
              >
                <span className="block font-semibold">1. Approve</span>
                <span className="text-[10px]">
                  {burnTxHash
                    ? "Done"
                    : needsApproval
                      ? "Required"
                      : "Sufficient"}
                </span>
              </div>

              <div
                className={`rounded-xl border p-2.5 ${
                  step === "burning"
                    ? "border-indigo-500 bg-indigo-500/15 text-white"
                    : burnTxHash
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-800 bg-slate-950/60 text-slate-400"
                }`}
              >
                <span className="block font-semibold">2. Burn (Base)</span>
                {burnTxHash ? (
                  <a
                    href={evmExplorerTxUrl(burnTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-mono text-[10px] underline"
                  >
                    {shortenAddress(burnTxHash, 3)}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : (
                  <span className="text-[10px]">Domain 6</span>
                )}
              </div>

              <div
                className={`rounded-xl border p-2.5 ${
                  step === "polling" || step === "minting"
                    ? "border-indigo-500 bg-indigo-500/15 text-white"
                    : mintTxHash
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-800 bg-slate-950/60 text-slate-400"
                }`}
              >
                <span className="block font-semibold">3. Mint (Stellar)</span>
                {mintTxHash ? (
                  <a
                    href={explorerTxUrl(mintTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-mono text-[10px] underline"
                  >
                    {shortenAddress(mintTxHash, 3)}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : (
                  <span className="text-[10px]">
                    {step === "polling" ? "Iris..." : "Domain 27"}
                  </span>
                )}
              </div>

              <div
                className={`rounded-xl border p-2.5 ${
                  step === "recording"
                    ? "border-indigo-500 bg-indigo-500/15 text-white"
                    : receiptResult
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-800 bg-slate-950/60 text-slate-400"
                }`}
              >
                <span className="block font-semibold">4. Receipt</span>
                {receiptResult ? (
                  <a
                    href={explorerTxUrl(receiptResult.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-mono text-[10px] underline"
                  >
                    #{receiptResult.receiptId}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : (
                  <span className="text-[10px]">CircleCctp</span>
                )}
              </div>
            </div>

            {pollStatus && step === "polling" && (
              <p className="text-xs text-cyan-300">{pollStatus}</p>
            )}

            {error && (
              <p className="flex items-start gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </p>
            )}

            {receiptResult && burnTxHash && mintTxHash && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Cross-Chain CCTP Settlement Receipt #{receiptResult.receiptId}{" "}
                  Confirmed!
                </div>
                <div className="flex flex-wrap gap-4 font-mono">
                  <a
                    href={evmExplorerTxUrl(burnTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline hover:text-white"
                  >
                    Base Burn <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={explorerTxUrl(mintTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline hover:text-white"
                  >
                    Stellar Mint <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={explorerTxUrl(receiptResult.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline hover:text-white"
                  >
                    OrbitSplit Receipt <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={
                busy ||
                !isUsdcGroup ||
                !selectedTransfer ||
                !burnCalc ||
                Boolean(amountError) ||
                (!burnTxHash && evm.connected && evm.isExpectedChain && !hasSufficientEvmUsdc)
              }
              onClick={() => void handleExecuteCctp()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Globe className="h-4 w-4" />
              )}
              {!burnTxHash && !evm.connected
                ? "Connect MetaMask EVM"
                : !burnTxHash && !evm.isExpectedChain
                  ? "Switch to Base Sepolia"
                  : !stellar.connected
                    ? "Connect Stellar Wallet"
                    : step === "approving"
                      ? "Approving Base Sepolia USDC (1/4)..."
                      : step === "burning"
                        ? "Burning USDC on Base Sepolia (2/4)..."
                        : step === "polling"
                          ? "Polling Circle Iris V2 Attestation (3/4)..."
                          : step === "minting"
                            ? "Sign Stellar CctpForwarder Mint (3/4)..."
                            : step === "recording"
                              ? "Sign OrbitSplit Receipt (4/4)..."
                              : mintTxHash && !receiptResult
                                ? "Retry Receipt Recording (Step 4)"
                                : burnTxHash && !mintTxHash
                                  ? "Resume Attestation & Stellar Mint"
                                  : "Bridge & Settle via Circle CCTP"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
