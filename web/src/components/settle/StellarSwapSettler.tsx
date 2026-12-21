"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Repeat,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import {
  DEFAULT_SLIPPAGE_BPS,
  PROTOCOL_LABELS,
  SLIPPAGE_PRESETS_BPS,
  TESTNET_SWAP_ASSETS,
  type TokenMeta,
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
  type PreferredEngine,
  type SwapHealthStatus,
  type SwapQuote,
  type WalletAssetBalance,
  buildSwapTransactionXdr,
  fetchBestSwapQuote,
  fetchStellarBalances,
  fetchSwapHealth,
  submitSignedStellarSwap,
} from "@/lib/swap-router";

type ExecutionPhase =
  | "idle"
  | "building-swap"
  | "awaiting-swap-sig"
  | "submitting-swap"
  | "awaiting-receipt-sig"
  | "recording-receipt"
  | "done";

export function StellarSwapSettler() {
  const searchParams = useSearchParams();
  const { stellar, openModal, signStellarTransaction } = useWallets();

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

  const [health, setHealth] = useState<SwapHealthStatus | null>(null);
  const [balances, setBalances] = useState<WalletAssetBalance[]>([]);
  const [preferredEngine, setPreferredEngine] =
    useState<PreferredEngine>("auto");

  const [sourceContractId, setSourceContractId] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>("");
  const [slippageBps, setSlippageBps] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [customSlippagePct, setCustomSlippagePct] = useState<string>("");

  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [phase, setPhase] = useState<ExecutionPhase>("idle");
  const [execError, setExecError] = useState<string | null>(null);
  const [pendingSwapTxHash, setPendingSwapTxHash] = useState<string | null>(
    null
  );
  const [completedTxs, setCompletedTxs] = useState<{
    swapTxHash: string;
    receiptTxHash: string;
    receiptId: number;
  } | null>(null);

  const loadHealthAndGroups = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const [h, gList] = await Promise.all([
        fetchSwapHealth(),
        fetchAllGroups(),
      ]);
      setHealth(h);
      const ordered = [...gList].reverse();
      setGroups(ordered);

      const requestedId = qpGroupId ? Number(qpGroupId) : NaN;
      if (
        Number.isInteger(requestedId) &&
        ordered.some((g) => g.id === requestedId)
      ) {
        setSelectedGroupId(requestedId);
      } else if (ordered.length > 0) {
        setSelectedGroupId((prev) =>
          prev && ordered.some((g) => g.id === prev) ? prev : ordered[0].id
        );
      }
    } finally {
      setLoadingGroups(false);
    }
  }, [qpGroupId]);

  const loadGroupState = useCallback(
    async (groupId: number, groupToken: string) => {
      setLoadingPlan(true);
      try {
        const [debtPlan, recList] = await Promise.all([
          fetchSettlementPlan(groupId),
          fetchGroupReceipts(groupId),
        ]);
        setPlan(debtPlan);
        setReceipts(recList);

        const destMeta = getTokenMeta(groupToken);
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
          let initialAmt = preferred.amount;
          if (matchingQp && qpAmount) {
            try {
              const qpBig = BigInt(qpAmount);
              if (qpBig > BigInt(0) && qpBig <= preferred.amount) {
                initialAmt = qpBig;
              }
            } catch {
              // ignore invalid query amount
            }
          }
          setAmountInput(formatTokenAmount(initialAmt, destMeta.decimals));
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

  const loadWalletBalances = useCallback(async (address: string) => {
    try {
      const list = await fetchStellarBalances(address);
      setBalances(list);
    } catch {
      setBalances([]);
    }
  }, []);

  useEffect(() => {
    void loadHealthAndGroups();
  }, [loadHealthAndGroups]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  useEffect(() => {
    if (!selectedGroup) return;
    setCompletedTxs(null);
    setPendingSwapTxHash(null);
    setExecError(null);
    void loadGroupState(selectedGroup.id, selectedGroup.settlementToken);
  }, [selectedGroup, loadGroupState]);

  useEffect(() => {
    if (stellar.connected && stellar.address) {
      void loadWalletBalances(stellar.address);
    } else {
      setBalances([]);
    }
  }, [stellar.connected, stellar.address, loadWalletBalances]);

  const destAsset: TokenMeta | null = useMemo(() => {
    if (!selectedGroup) return null;
    return getTokenMeta(selectedGroup.settlementToken);
  }, [selectedGroup]);

  const sourceCandidates = useMemo(() => {
    if (!selectedGroup) return TESTNET_SWAP_ASSETS;
    return TESTNET_SWAP_ASSETS.filter(
      (a) => a.contractId !== selectedGroup.settlementToken
    );
  }, [selectedGroup]);

  useEffect(() => {
    if (sourceCandidates.length === 0) return;
    if (!sourceCandidates.some((c) => c.contractId === sourceContractId)) {
      setSourceContractId(sourceCandidates[0].contractId);
    }
  }, [sourceCandidates, sourceContractId]);

  const sourceAsset: TokenMeta | null = useMemo(
    () =>
      sourceCandidates.find((a) => a.contractId === sourceContractId) ?? null,
    [sourceCandidates, sourceContractId]
  );

  const selectedTransfer: DebtTransferData | null = useMemo(
    () =>
      plan.find((t) => `${t.debtor}-${t.creditor}` === selectedTransferKey) ??
      null,
    [plan, selectedTransferKey]
  );

  let parsedDestAmount: bigint | null = null;
  let amountValidationError: string | null = null;
  if (destAsset && selectedTransfer && amountInput.trim()) {
    try {
      const parsed = parseTokenAmount(amountInput, destAsset.decimals);
      if (parsed > selectedTransfer.amount) {
        amountValidationError = `Amount exceeds owed debt (${formatTokenAmount(
          selectedTransfer.amount,
          destAsset.decimals
        )} ${destAsset.symbol}).`;
      } else {
        parsedDestAmount = parsed;
      }
    } catch (err) {
      amountValidationError =
        err instanceof Error ? err.message : "Invalid amount.";
    }
  }

  const refreshQuote = useCallback(async () => {
    if (!sourceAsset || !destAsset || !parsedDestAmount) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    setQuoting(true);
    setQuoteError(null);
    try {
      const q = await fetchBestSwapQuote({
        sourceAsset,
        destAsset,
        destAmount: parsedDestAmount,
        slippageBps,
        preferredEngine,
      });
      setQuote(q);
    } catch (err) {
      setQuote(null);
      setQuoteError(
        err instanceof Error ? err.message : "Failed to fetch swap quote."
      );
    } finally {
      setQuoting(false);
    }
  }, [sourceAsset, destAsset, parsedDestAmount, slippageBps, preferredEngine]);

  useEffect(() => {
    if (!sourceAsset || !destAsset || !parsedDestAmount) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    const timer = setTimeout(() => {
      void refreshQuote();
    }, 350);
    return () => clearTimeout(timer);
  }, [sourceAsset, destAsset, parsedDestAmount, slippageBps, preferredEngine, refreshQuote]);

  const sourceBalance = useMemo(
    () => balances.find((b) => b.contractId === sourceAsset?.contractId),
    [balances, sourceAsset]
  );

  const hasSufficientBalance =
    !quote ||
    !sourceBalance ||
    sourceBalance.balanceStroops >= quote.maxAmountIn;

  const isConnectedDebtor =
    Boolean(stellar.connected) &&
    Boolean(stellar.address) &&
    Boolean(selectedTransfer) &&
    stellar.address === selectedTransfer?.debtor;

  async function recordReceiptStep(swapTxHash: string) {
    if (!selectedGroup || !selectedTransfer || !parsedDestAmount || !stellar.address) {
      return;
    }
    const alreadyUsed = await isExternalRefUsed(swapTxHash);
    if (alreadyUsed) {
      throw new Error(
        `Swap transaction ${shortenAddress(swapTxHash, 6)} is already recorded on-chain.`
      );
    }

    setPhase("awaiting-receipt-sig");
    const receiptRes = await recordSettlementReceipt(
      {
        caller: stellar.address,
        groupId: selectedGroup.id,
        debtor: selectedTransfer.debtor,
        creditor: selectedTransfer.creditor,
        amount: parsedDestAmount,
        source: "StellarSwap",
        externalRef: swapTxHash,
      },
      signStellarTransaction
    );

    setCompletedTxs({
      swapTxHash,
      receiptTxHash: receiptRes.txHash,
      receiptId: receiptRes.value,
    });
    setPendingSwapTxHash(null);
    setPhase("done");

    await Promise.all([
      loadGroupState(selectedGroup.id, selectedGroup.settlementToken),
      loadWalletBalances(stellar.address),
    ]);
  }

  async function handleExecuteSwapSettlement() {
    setExecError(null);
    setCompletedTxs(null);

    if (!stellar.connected || !stellar.address) {
      openModal();
      return;
    }
    if (!selectedGroup || !selectedTransfer || !quote || !parsedDestAmount) {
      setExecError("Select a valid debt transfer and wait for a live quote.");
      return;
    }
    if (!isConnectedDebtor) {
      setExecError(
        "Connect the debtor's Stellar wallet to execute this swap settlement."
      );
      return;
    }

    try {
      let swapTxHash = pendingSwapTxHash;

      if (!swapTxHash) {
        setPhase("building-swap");
        const unsignedXdr = await buildSwapTransactionXdr({
          quote,
          from: stellar.address,
          to: selectedTransfer.creditor,
        });

        setPhase("awaiting-swap-sig");
        const signedXdr = await signStellarTransaction(unsignedXdr);

        setPhase("submitting-swap");
        const swapRes = await submitSignedStellarSwap(signedXdr);
        swapTxHash = swapRes.txHash;
        setPendingSwapTxHash(swapTxHash);
      }

      await recordReceiptStep(swapTxHash);
    } catch (err) {
      setExecError(
        err instanceof Error ? err.message : "Swap settlement failed."
      );
      setPhase("idle");
    }
  }

  function handleCustomSlippageChange(val: string) {
    setCustomSlippagePct(val);
    const num = Number(val);
    if (!Number.isNaN(num) && num >= 0.01 && num <= 10) {
      setSlippageBps(Math.round(num * 100));
    }
  }

  const busy = phase !== "idle" && phase !== "done";

  return (
    <div className="space-y-6">
      {/* Routing & Protocol Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium ${
                health?.apiKeyConfigured
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-cyan-500/15 text-cyan-300"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {health?.apiKeyConfigured
                ? "Soroswap Aggregator Key Active"
                : "Live Horizon SDEX Active (Zero-Key Mode)"}
            </span>
            <span className="text-slate-400">
              Testnet:{" "}
              {(health?.activeProtocols ?? ["soroswap", "sdex"])
                .map((p) => PROTOCOL_LABELS[p] ?? p)
                .join(", ")}
            </span>
            <span className="hidden text-slate-500 md:inline">
              &middot; Mainnet AMMs: Curve, Sushi, Soroswap, Aquarius
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
          {(
            [
              { id: "auto", label: "Auto" },
              { id: "horizon-sdex", label: "Stellar SDEX" },
              { id: "soroswap", label: "Soroswap API" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setPreferredEngine(mode.id)}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                preferredEngine === mode.id
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Group & Debt Selection */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                1. Select Group &amp; Debt
              </h2>
              <button
                type="button"
                onClick={() => void loadHealthAndGroups()}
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
                Loading groups from Stellar Testnet...
              </div>
            ) : groups.length === 0 ? (
              <p className="text-xs text-slate-400">
                No on-chain groups found yet. Create one on the Groups page
                first.
              </p>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Group
                  </label>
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
                </div>

                {loadingPlan ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    Loading net-debt plan...
                  </div>
                ) : plan.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    This group has no outstanding debts.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-300">
                      Active Debt Transfers ({plan.length})
                    </span>
                    {plan.map((t) => {
                      const key = `${t.debtor}-${t.creditor}`;
                      const active = key === selectedTransferKey;
                      const isMine =
                        stellar.connected && stellar.address === t.debtor;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setSelectedTransferKey(key);
                            if (destAsset) {
                              setAmountInput(
                                formatTokenAmount(t.amount, destAsset.decimals)
                              );
                            }
                            setPendingSwapTxHash(null);
                            setCompletedTxs(null);
                            setExecError(null);
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-500/10"
                              : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 font-mono">
                              <span className="text-rose-300">
                                {shortenAddress(t.debtor, 4)}
                              </span>
                              <ArrowRight className="h-3 w-3 text-slate-500" />
                              <span className="text-emerald-300">
                                {shortenAddress(t.creditor, 4)}
                              </span>
                            </div>
                            {isMine && (
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                                Your debt
                              </span>
                            )}
                          </div>
                          {destAsset && (
                            <p className="mt-1 font-mono text-xs font-semibold text-white">
                              {formatTokenAmount(t.amount, destAsset.decimals)}{" "}
                              {destAsset.symbol}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedTransfer && destAsset && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-300">
                        Creditor Receives ({destAsset.symbol})
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setAmountInput(
                            formatTokenAmount(
                              selectedTransfer.amount,
                              destAsset.decimals
                            )
                          )
                        }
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
                    {amountValidationError && (
                      <p className="mt-1.5 text-xs text-rose-400">
                        {amountValidationError}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Recent Group Receipts */}
          {receipts.length > 0 && destAsset && (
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
                    {formatTokenAmount(r.amount, destAsset.decimals)}{" "}
                    {destAsset.symbol}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Pay-With Asset, Slippage, Quote & Execution */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                2. Pay-With Asset &amp; Slippage
              </h2>
              <button
                type="button"
                onClick={() => void refreshQuote()}
                disabled={quoting || !parsedDestAmount}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${quoting ? "animate-spin" : ""}`}
                />
                Refresh Quote
              </button>
            </div>

            {/* Source Asset Picker */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {sourceCandidates.map((asset) => {
                const selected = asset.contractId === sourceContractId;
                const bal = balances.find(
                  (b) => b.contractId === asset.contractId
                );
                return (
                  <button
                    key={asset.contractId}
                    type="button"
                    onClick={() => setSourceContractId(asset.contractId)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-cyan-500 bg-cyan-500/10"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {asset.symbol}
                      </span>
                      {bal && (
                        <span className="font-mono text-xs text-slate-300">
                          {bal.formattedBalance}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {asset.name}
                    </p>
                    {bal && !bal.hasTrustline && (
                      <p className="mt-1 text-[10px] text-amber-400">
                        No trustline on Testnet account
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Slippage Tolerance Controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                  Max Slippage Tolerance
                </span>
                <span className="font-mono text-cyan-300">
                  {(slippageBps / 100).toFixed(2)}% ({slippageBps} bps)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {SLIPPAGE_PRESETS_BPS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setSlippageBps(preset);
                      setCustomSlippagePct("");
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      slippageBps === preset && !customSlippagePct
                        ? "border-cyan-500 bg-cyan-500/15 text-cyan-200"
                        : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    {(preset / 100).toFixed(2).replace(/\.00$/, "")}%
                  </button>
                ))}
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={customSlippagePct}
                    onChange={(e) => handleCustomSlippageChange(e.target.value)}
                    placeholder="Custom"
                    className="w-16 bg-transparent font-mono text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  />
                  <span className="text-xs text-slate-400">%</span>
                </div>
              </div>

              {slippageBps > 300 && (
                <p className="flex items-center gap-1.5 text-xs text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  High slippage tolerance (&gt;3%) may result in unfavorable
                  execution.
                </p>
              )}
            </div>

            {/* Live Quote Box */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
              {quoting ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                  Fetching live exact-output quote...
                </div>
              ) : quoteError ? (
                <div className="flex items-start gap-2 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{quoteError}</span>
                </div>
              ) : quote ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
                      {quote.engine === "soroswap"
                        ? "Soroswap Aggregator"
                        : "Live Stellar SDEX"}
                    </span>
                    {quote.priceImpactPct && (
                      <span className="text-xs text-slate-400">
                        Price Impact:{" "}
                        <strong className="font-mono text-slate-200">
                          {quote.priceImpactPct}%
                        </strong>
                      </span>
                    )}
                  </div>

                  {quote.engineNote && (
                    <p className="text-[11px] text-slate-400">
                      {quote.engineNote}
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 text-xs sm:grid-cols-3">
                    <div>
                      <span className="block text-slate-400">
                        Estimated Spend
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-semibold text-white">
                        {formatTokenAmount(
                          quote.amountIn,
                          quote.sourceAsset.decimals
                        )}{" "}
                        {quote.sourceAsset.symbol}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400">
                        Max Spend (Slippage)
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-semibold text-cyan-300">
                        {formatTokenAmount(
                          quote.maxAmountIn,
                          quote.sourceAsset.decimals
                        )}{" "}
                        {quote.sourceAsset.symbol}
                      </span>
                    </div>
                    <div>
                      <span className="block text-slate-400">
                        Exact Creditor Payout
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-semibold text-emerald-300">
                        {formatTokenAmount(
                          quote.amountOut,
                          quote.destAsset.decimals
                        )}{" "}
                        {quote.destAsset.symbol}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t border-slate-800 pt-3">
                    <span className="block text-[11px] font-medium text-slate-400">
                      Route Breakdown
                    </span>
                    {quote.routePlan.map((step, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {step.path.map((hop, hIdx) => (
                            <span
                              key={`${hop}-${hIdx}`}
                              className="inline-flex items-center gap-1.5"
                            >
                              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-white">
                                {hop}
                              </span>
                              {hIdx < step.path.length - 1 && (
                                <ArrowRight className="h-3 w-3 text-slate-500" />
                              )}
                            </span>
                          ))}
                        </div>
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                          {PROTOCOL_LABELS[step.protocol] ?? step.protocol} (
                          {step.percent}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  Select a debt transfer and source asset to preview a live
                  quote.
                </p>
              )}
            </div>

            {/* Guardrails */}
            {stellar.connected && selectedTransfer && !isConnectedDebtor && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                Connected wallet ({shortenAddress(stellar.address ?? "", 5)}) is
                not the debtor ({shortenAddress(selectedTransfer.debtor, 5)})
                for this transfer.
              </div>
            )}

            {stellar.connected && quote && !hasSufficientBalance && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                Insufficient {quote.sourceAsset.symbol} balance for max spend (
                {formatTokenAmount(
                  quote.maxAmountIn,
                  quote.sourceAsset.decimals
                )}{" "}
                {quote.sourceAsset.symbol}).
              </div>
            )}

            {pendingSwapTxHash && !completedTxs && (
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs text-cyan-200 space-y-1.5">
                <p className="font-semibold">
                  Step 1 confirmed — swap delivered to creditor!
                </p>
                <p>
                  Swap Tx:{" "}
                  <a
                    href={explorerTxUrl(pendingSwapTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono underline"
                  >
                    {shortenAddress(pendingSwapTxHash, 6)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </p>
                <p className="text-cyan-300">
                  Click below to retry Step 2 (recording the on-chain
                  StellarSwap receipt) without swapping again.
                </p>
              </div>
            )}

            {execError && (
              <p className="flex items-start gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{execError}</span>
              </p>
            )}

            {completedTxs && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Swap &amp; Settlement Receipt #{completedTxs.receiptId}{" "}
                  Confirmed!
                </div>
                <div className="flex flex-wrap gap-4 font-mono">
                  <a
                    href={explorerTxUrl(completedTxs.swapTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline hover:text-white"
                  >
                    Swap Tx: {shortenAddress(completedTxs.swapTxHash, 6)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={explorerTxUrl(completedTxs.receiptTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline hover:text-white"
                  >
                    Receipt Tx: {shortenAddress(completedTxs.receiptTxHash, 6)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={
                busy ||
                (!pendingSwapTxHash &&
                  (!quote ||
                    !isConnectedDebtor ||
                    !hasSufficientBalance ||
                    Boolean(amountValidationError)))
              }
              onClick={() => void handleExecuteSwapSettlement()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 py-3 text-sm font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Repeat className="h-4 w-4" />
              )}
              {!stellar.connected
                ? "Connect Stellar Wallet"
                : pendingSwapTxHash
                  ? "Retry Receipt Recording (Step 2)"
                  : phase === "building-swap"
                    ? "Building Swap Transaction..."
                    : phase === "awaiting-swap-sig"
                      ? "Sign Swap in Wallet (1/2)..."
                      : phase === "submitting-swap"
                        ? "Submitting Swap to Stellar..."
                        : phase === "awaiting-receipt-sig"
                          ? "Sign Settlement Receipt (2/2)..."
                          : phase === "recording-receipt"
                            ? "Recording Receipt..."
                            : "Swap & Settle Debt"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
