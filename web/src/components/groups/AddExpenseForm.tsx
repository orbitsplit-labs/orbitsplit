"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Receipt } from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import {
  formatTokenAmount,
  getTokenMeta,
  parseTokenAmount,
  shortenAddress,
} from "@/lib/config";
import {
  type GroupData,
  recordCustomExpense,
  recordEqualExpense,
} from "@/lib/settlement-client";

interface AddExpenseFormProps {
  group: GroupData;
  onRecorded: (txHash: string) => void;
}

export function AddExpenseForm({ group, onRecorded }: AddExpenseFormProps) {
  const { stellar, openModal, signStellarTransaction } = useWallets();
  const token = getTokenMeta(group.settlementToken);

  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [description, setDescription] = useState("");
  const [totalInput, setTotalInput] = useState("");
  const [participants, setParticipants] = useState<string[]>(group.members);
  const [customShares, setCustomShares] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setParticipants(group.members);
    setCustomShares({});
    setError(null);
  }, [group.id, group.members]);

  const isMember =
    Boolean(stellar.address) &&
    group.members.includes(stellar.address as string);

  function toggleParticipant(addr: string) {
    setParticipants((prev) =>
      prev.includes(addr) ? prev.filter((p) => p !== addr) : [...prev, addr]
    );
  }

  let parsedTotal: bigint | null = null;
  try {
    if (totalInput.trim()) {
      parsedTotal = parseTokenAmount(totalInput, token.decimals);
    }
  } catch {
    parsedTotal = null;
  }

  let customSum = BigInt(0);
  let customSharesValid = participants.length > 0 && parsedTotal !== null;
  const parsedSharesMap: Record<string, bigint> = {};
  if (splitMode === "custom") {
    for (const p of participants) {
      const val = customShares[p] ?? "";
      try {
        const amt = parseTokenAmount(val, token.decimals);
        parsedSharesMap[p] = amt;
        customSum += amt;
      } catch {
        customSharesValid = false;
      }
    }
    if (parsedTotal === null || customSum !== parsedTotal) {
      customSharesValid = false;
    }
  }

  const equalPreview =
    splitMode === "equal" && parsedTotal !== null && participants.length > 0
      ? (() => {
          const n = BigInt(participants.length);
          const base = parsedTotal / n;
          const rem = parsedTotal % n;
          return { base, rem };
        })()
      : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!stellar.connected || !stellar.address) {
      openModal();
      return;
    }
    if (!isMember) {
      setError("Your connected Stellar address is not a member of this group.");
      return;
    }
    if (!description.trim()) {
      setError("Enter an expense description.");
      return;
    }
    if (participants.length === 0) {
      setError("Select at least one participant.");
      return;
    }

    let totalAmount: bigint;
    try {
      totalAmount = parseTokenAmount(totalInput, token.decimals);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid total amount.");
      return;
    }

    setSubmitting(true);
    try {
      if (splitMode === "equal") {
        const res = await recordEqualExpense(
          {
            payer: stellar.address,
            groupId: group.id,
            totalAmount,
            participants,
            description: description.trim(),
          },
          signStellarTransaction
        );
        setDescription("");
        setTotalInput("");
        onRecorded(res.txHash);
      } else {
        if (!customSharesValid) {
          throw new Error(
            "Custom shares must be positive numbers summing to the total amount."
          );
        }
        const orderedShares = participants.map((p) => parsedSharesMap[p]);
        const res = await recordCustomExpense(
          {
            payer: stellar.address,
            groupId: group.id,
            totalAmount,
            participants,
            shares: orderedShares,
            description: description.trim(),
          },
          signStellarTransaction
        );
        setDescription("");
        setTotalInput("");
        setCustomShares({});
        onRecorded(res.txHash);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to record expense."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!stellar.connected) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center">
        <p className="text-sm text-slate-300">
          Connect a Stellar wallet to log an expense for{" "}
          <strong className="text-white">{group.name}</strong>.
        </p>
        <button
          type="button"
          onClick={openModal}
          className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Connect Stellar Wallet
        </button>
      </div>
    );
  }

  if (!isMember) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
        Your connected wallet ({shortenAddress(stellar.address ?? "", 5)}) is
        not a member of <strong>{group.name}</strong>. Ask the group creator to
        add you before logging expenses.
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
        <button
          type="button"
          onClick={() => setSplitMode("equal")}
          className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
            splitMode === "equal"
              ? "bg-indigo-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          Equal Split
        </button>
        <button
          type="button"
          onClick={() => setSplitMode("custom")}
          className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
            splitMode === "custom"
              ? "bg-indigo-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          Custom Split
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Description
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Hotel & Flights"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Total Amount ({token.symbol})
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={totalInput}
            onChange={(e) => setTotalInput(e.target.value)}
            placeholder="0.00"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Participants ({participants.length}/{group.members.length})
          </span>
          <button
            type="button"
            onClick={() => setParticipants(group.members)}
            className="text-xs text-indigo-400 hover:text-indigo-300"
          >
            Select All
          </button>
        </div>

        <div className="space-y-2">
          {group.members.map((member) => {
            const checked = participants.includes(member);
            return (
              <div
                key={member}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2"
              >
                <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleParticipant(member)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-500"
                  />
                  <span className="font-mono text-slate-200">
                    {shortenAddress(member, 6)}
                  </span>
                  {member === stellar.address && (
                    <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                      You
                    </span>
                  )}
                </label>

                {splitMode === "custom" && checked && (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={customShares[member] ?? ""}
                    onChange={(e) =>
                      setCustomShares((prev) => ({
                        ...prev,
                        [member]: e.target.value,
                      }))
                    }
                    placeholder={`0 ${token.symbol}`}
                    className="w-32 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-right font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {splitMode === "equal" && equalPreview && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300">
          Each participant owes{" "}
          <strong className="font-mono text-white">
            {formatTokenAmount(equalPreview.base, token.decimals)} {token.symbol}
          </strong>
          {equalPreview.rem > BigInt(0) &&
            " (+1 base unit remainder distributed deterministically)"}
          .
        </div>
      )}

      {splitMode === "custom" && parsedTotal !== null && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            customSharesValid
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-300"
          }`}
        >
          Assigned:{" "}
          <strong className="font-mono">
            {formatTokenAmount(customSum, token.decimals)}
          </strong>{" "}
          /{" "}
          <strong className="font-mono">
            {formatTokenAmount(parsedTotal, token.decimals)} {token.symbol}
          </strong>
        </div>
      )}

      {error && (
        <p className="flex items-start gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || (splitMode === "custom" && !customSharesValid)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Receipt className="h-4 w-4" />
        )}
        Record {splitMode === "equal" ? "Equal" : "Custom"} Expense
      </button>
    </form>
  );
}
