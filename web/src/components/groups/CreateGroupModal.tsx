"use client";

import { useState } from "react";
import { AlertCircle, Loader2, Plus, Trash2, Users, X } from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import { TESTNET_TOKENS, shortenAddress } from "@/lib/config";
import {
  createGroup,
  isValidStellarAccount,
  isValidStellarContract,
} from "@/lib/settlement-client";

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (groupId: number, txHash: string) => void;
}

export function CreateGroupModal({
  isOpen,
  onClose,
  onCreated,
}: CreateGroupModalProps) {
  const { stellar, openModal, signStellarTransaction } = useWallets();
  const [name, setName] = useState("");
  const [tokenMode, setTokenMode] = useState<string>(
    TESTNET_TOKENS[0].contractId
  );
  const [customToken, setCustomToken] = useState("");
  const [memberInput, setMemberInput] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isCustom = tokenMode === "custom";
  const settlementToken = isCustom ? customToken.trim() : tokenMode;

  function handleAddMember() {
    setError(null);
    const candidate = memberInput.trim();
    if (!candidate) return;
    if (!isValidStellarAccount(candidate)) {
      setError("Enter a valid Stellar account address (G...).");
      return;
    }
    if (stellar.address && candidate === stellar.address) {
      setError("Your connected address is added automatically as creator.");
      return;
    }
    if (members.includes(candidate)) {
      setError("Member address is already in the list.");
      return;
    }
    setMembers((prev) => [...prev, candidate]);
    setMemberInput("");
  }

  function handleRemoveMember(addr: string) {
    setMembers((prev) => prev.filter((m) => m !== addr));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!stellar.connected || !stellar.address) {
      openModal();
      return;
    }
    if (!name.trim()) {
      setError("Group name is required.");
      return;
    }
    if (!isValidStellarContract(settlementToken)) {
      setError("Select a valid Stellar token contract address (C...).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createGroup(
        {
          creator: stellar.address,
          name: name.trim(),
          settlementToken,
          initialMembers: members,
        },
        signStellarTransaction
      );
      setName("");
      setMembers([]);
      setCustomToken("");
      onCreated(res.value, res.txHash);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create group on-chain."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-group-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-indigo-400" />
            <h2
              id="create-group-title"
              className="text-lg font-semibold text-white"
            >
              Create Expense Group
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Group Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Lisbon Offsite 2026"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Settlement Token
            </label>
            <div className="grid grid-cols-3 gap-2">
              {TESTNET_TOKENS.map((tok) => (
                <button
                  key={tok.contractId}
                  type="button"
                  onClick={() => setTokenMode(tok.contractId)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    tokenMode === tok.contractId
                      ? "border-indigo-500 bg-indigo-500/15 text-indigo-200"
                      : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {tok.symbol}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTokenMode("custom")}
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  isCustom
                    ? "border-indigo-500 bg-indigo-500/15 text-indigo-200"
                    : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                }`}
              >
                Custom SAC
              </button>
            </div>
            {isCustom && (
              <input
                type="text"
                value={customToken}
                onChange={(e) => setCustomToken(e.target.value)}
                placeholder="C... Stellar Asset Contract ID"
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Additional Members (optional)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={memberInput}
                onChange={(e) => setMemberInput(e.target.value)}
                placeholder="G... Stellar address"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddMember}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Creator (
              {stellar.address
                ? shortenAddress(stellar.address, 5)
                : "connect wallet"}
              ) is included automatically.
            </p>

            {members.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {members.map((m) => (
                  <li
                    key={m}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-200"
                  >
                    <span>{shortenAddress(m, 5)}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      aria-label={`Remove ${m}`}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <p className="flex items-start gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {stellar.connected ? "Create Group" : "Connect Wallet"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
