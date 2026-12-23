"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import {
  ORBITSPLIT_CONFIG,
  formatTokenAmount,
  getTokenMeta,
  shortenAddress,
} from "@/lib/config";
import {
  type DebtTransferData,
  type GroupData,
  type MemberBalanceData,
  type SettlementReceiptData,
  settleDirect,
} from "@/lib/settlement-client";

interface DebtSimplificationPanelProps {
  group: GroupData;
  balances: MemberBalanceData[];
  plan: DebtTransferData[];
  receipts: SettlementReceiptData[];
  onSettled: (txHash: string) => void;
}

export function DebtSimplificationPanel({
  group,
  balances,
  plan,
  receipts,
  onSettled,
}: DebtSimplificationPanelProps) {
  const { stellar, signStellarTransaction } = useWallets();
  const token = getTokenMeta(group.settlementToken);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const zero = BigInt(0);

  async function handleSettleDirect(transfer: DebtTransferData) {
    setError(null);
    const key = `${transfer.debtor}-${transfer.creditor}`;
    setSettlingKey(key);
    try {
      const res = await settleDirect(
        {
          debtor: transfer.debtor,
          groupId: group.id,
          creditor: transfer.creditor,
          amount: transfer.amount,
        },
        signStellarTransaction
      );
      onSettled(res.txHash);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Direct settlement failed."
      );
    } finally {
      setSettlingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Member Net Balances */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-white">
          Member Net Balances
        </h3>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {balances.map((entry) => {
            const isPositive = entry.netBalance > zero;
            const isNegative = entry.netBalance < zero;
            return (
              <div
                key={entry.member}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-200">
                    {shortenAddress(entry.member, 5)}
                  </span>
                  {entry.member === stellar.address && (
                    <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                      You
                    </span>
                  )}
                  {entry.member === group.creator && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      Creator
                    </span>
                  )}
                </div>

                <span
                  className={`font-mono text-xs font-semibold ${
                    isPositive
                      ? "text-emerald-400"
                      : isNegative
                        ? "text-rose-400"
                        : "text-slate-400"
                  }`}
                >
                  {isPositive ? "+" : ""}
                  {formatTokenAmount(entry.netBalance, token.decimals)}{" "}
                  {token.symbol}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Deterministic Debt-Netting Plan */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Net-Debt Simplification Plan
          </h3>
          <span className="text-xs text-slate-400">
            {plan.length} transfer{plan.length === 1 ? "" : "s"} required
          </span>
        </div>

        {error && (
          <p className="mb-3 flex items-start gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        {plan.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            All balances in this group are settled.
          </div>
        ) : (
          <div className="space-y-2.5">
            {plan.map((t) => {
              const key = `${t.debtor}-${t.creditor}`;
              const isDebtor =
                stellar.connected && stellar.address === t.debtor;
              const busy = settlingKey === key;

              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                >
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-rose-300">
                      {shortenAddress(t.debtor, 5)}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                    <span className="font-mono text-emerald-300">
                      {shortenAddress(t.creditor, 5)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-white">
                      {formatTokenAmount(t.amount, token.decimals)}{" "}
                      {token.symbol}
                    </span>
                    {isDebtor && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSettleDirect(t)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Settle Direct
                      </button>
                    )}
                    <Link
                      href={`/settle?groupId=${group.id}&debtor=${encodeURIComponent(t.debtor)}&creditor=${encodeURIComponent(t.creditor)}&amount=${t.amount.toString()}`}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
                    >
                      Pay via Swap
                    </Link>
                    {group.settlementToken ===
                      ORBITSPLIT_CONFIG.stellarUsdcContractId && (
                      <Link
                        href={`/settle?rail=cctp&groupId=${group.id}&debtor=${encodeURIComponent(t.debtor)}&creditor=${encodeURIComponent(t.creditor)}&amount=${t.amount.toString()}`}
                        className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
                      >
                        Pay via CCTP
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Settlement Receipts */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-white">
          On-Chain Settlement Receipts ({receipts.length})
        </h3>
        {receipts.length === 0 ? (
          <p className="text-xs text-slate-400">
            No settlements recorded yet for this group.
          </p>
        ) : (
          <div className="space-y-2">
            {receipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span className="font-mono text-slate-200">
                    {shortenAddress(r.debtor, 4)} &rarr;{" "}
                    {shortenAddress(r.creditor, 4)}
                  </span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                    {r.source}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {r.externalRef && (
                    <span className="font-mono text-[11px] text-slate-400">
                      {r.externalRef}
                    </span>
                  )}
                  <span className="font-mono font-semibold text-white">
                    {formatTokenAmount(r.amount, token.decimals)} {token.symbol}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
