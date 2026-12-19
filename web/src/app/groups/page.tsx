"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import { AddExpenseForm } from "@/components/groups/AddExpenseForm";
import { CreateGroupModal } from "@/components/groups/CreateGroupModal";
import { DebtSimplificationPanel } from "@/components/groups/DebtSimplificationPanel";
import {
  explorerTxUrl,
  formatTokenAmount,
  getTokenMeta,
  shortenAddress,
} from "@/lib/config";
import {
  type DebtTransferData,
  type ExpenseData,
  type GroupData,
  type MemberBalanceData,
  type SettlementReceiptData,
  addMember,
  fetchAllGroups,
  fetchGroupBalances,
  fetchGroupExpenses,
  fetchGroupReceipts,
  fetchSettlementPlan,
  isValidStellarAccount,
} from "@/lib/settlement-client";

type GroupTab = "balances" | "add-expense" | "expenses";

export default function GroupsPage() {
  const { stellar, openModal, signStellarTransaction } = useWallets();

  const [groups, setGroups] = useState<GroupData[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [balances, setBalances] = useState<MemberBalanceData[]>([]);
  const [plan, setPlan] = useState<DebtTransferData[]>([]);
  const [expenses, setExpenses] = useState<ExpenseData[]>([]);
  const [receipts, setReceipts] = useState<SettlementReceiptData[]>([]);

  const [activeTab, setActiveTab] = useState<GroupTab>("balances");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [showAddMember, setShowAddMember] = useState(false);
  const [newMemberAddr, setNewMemberAddr] = useState("");
  const [addingMember, setAddingMember] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [txNotice, setTxNotice] = useState<{
    label: string;
    txHash: string;
  } | null>(null);

  const loadGroups = useCallback(async (preferredId?: number) => {
    setLoadingGroups(true);
    setError(null);
    try {
      const list = await fetchAllGroups();
      const ordered = [...list].reverse();
      setGroups(ordered);
      if (preferredId !== undefined) {
        setSelectedGroupId(preferredId);
      } else if (ordered.length > 0) {
        setSelectedGroupId((prev) =>
          prev && ordered.some((g) => g.id === prev) ? prev : ordered[0].id
        );
      } else {
        setSelectedGroupId(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load groups from RPC."
      );
    } finally {
      setLoadingGroups(false);
    }
  }, []);

  const loadGroupDetails = useCallback(async (groupId: number) => {
    setLoadingDetails(true);
    setError(null);
    try {
      const [bal, debtPlan, expList, recList] = await Promise.all([
        fetchGroupBalances(groupId),
        fetchSettlementPlan(groupId),
        fetchGroupExpenses(groupId),
        fetchGroupReceipts(groupId),
      ]);
      setBalances(bal);
      setPlan(debtPlan);
      setExpenses(expList);
      setReceipts(recList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load group details."
      );
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (selectedGroupId !== null) {
      void loadGroupDetails(selectedGroupId);
    } else {
      setBalances([]);
      setPlan([]);
      setExpenses([]);
      setReceipts([]);
    }
  }, [selectedGroupId, loadGroupDetails]);

  const selectedGroup =
    groups.find((g) => g.id === selectedGroupId) ?? null;

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup) return;
    setError(null);

    if (!stellar.connected || !stellar.address) {
      openModal();
      return;
    }

    const candidate = newMemberAddr.trim();
    if (!isValidStellarAccount(candidate)) {
      setError("Enter a valid Stellar account address (G...).");
      return;
    }

    setAddingMember(true);
    try {
      const res = await addMember(
        {
          caller: stellar.address,
          groupId: selectedGroup.id,
          newMember: candidate,
        },
        signStellarTransaction
      );
      setNewMemberAddr("");
      setShowAddMember(false);
      setTxNotice({ label: "Member added", txHash: res.txHash });
      await loadGroups(selectedGroup.id);
      await loadGroupDetails(selectedGroup.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add member.");
    } finally {
      setAddingMember(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
            <Layers className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-white">
              Groups &amp; Expense Splitting
            </h1>
            <p className="text-xs text-slate-400">
              Live state on Stellar Testnet settlement contract
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadGroups(selectedGroupId ?? undefined)}
            disabled={loadingGroups}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingGroups ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            New Group
          </button>
        </div>
      </div>

      {/* Tx Banner */}
      {txNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              <strong>{txNotice.label}</strong> confirmed on Stellar Testnet.
            </span>
            <a
              href={explorerTxUrl(txNotice.txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-emerald-300 underline hover:text-emerald-200"
            >
              {shortenAddress(txNotice.txHash, 6)}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <button
            type="button"
            onClick={() => setTxNotice(null)}
            aria-label="Dismiss notification"
            className="text-emerald-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Group List */}
        <aside className="space-y-2.5 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            On-Chain Groups ({groups.length})
          </h2>

          {loadingGroups ? (
            <div className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Loading groups from Soroban RPC...
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 text-xs text-slate-400">
              No groups found on-chain yet. Click <strong>New Group</strong> to
              create one.
            </div>
          ) : (
            <div className="space-y-2">
              {groups.map((g) => {
                const active = g.id === selectedGroupId;
                const tok = getTokenMeta(g.settlementToken);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroupId(g.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      active
                        ? "border-indigo-500/60 bg-indigo-500/10"
                        : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{g.name}</span>
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                        #{g.id}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {g.members.length} members
                      </span>
                      <span className="font-mono text-slate-300">
                        {tok.symbol}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Workspace: Selected Group */}
        <section className="lg:col-span-8">
          {!selectedGroup ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
              Select a group on the left to inspect balances, log expenses, or
              settle debts.
            </div>
          ) : (
            <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              {/* Group Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-bold text-white">
                      {selectedGroup.name}
                    </h2>
                    <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-xs text-indigo-300">
                      Group #{selectedGroup.id}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Token:{" "}
                    <span className="font-mono text-slate-200">
                      {getTokenMeta(selectedGroup.settlementToken).symbol}
                    </span>{" "}
                    &middot; Creator:{" "}
                    <span className="font-mono text-slate-300">
                      {shortenAddress(selectedGroup.creator, 5)}
                    </span>
                  </p>
                </div>

                {stellar.address === selectedGroup.creator && (
                  <button
                    type="button"
                    onClick={() => setShowAddMember((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500/50"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-indigo-400" />
                    Add Member
                  </button>
                )}
              </div>

              {/* Add Member Inline Form (Creator-only) */}
              {showAddMember && (
                <form
                  onSubmit={(e) => void handleAddMember(e)}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                >
                  <input
                    type="text"
                    value={newMemberAddr}
                    onChange={(e) => setNewMemberAddr(e.target.value)}
                    placeholder="New member Stellar address (G...)"
                    className="min-w-[240px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={addingMember}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {addingMember && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Confirm Add
                  </button>
                </form>
              )}

              {/* Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("balances")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "balances"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  Balances &amp; Debt Plan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("add-expense")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "add-expense"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  Log Expense
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("expenses")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "expenses"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  Expenses ({expenses.length})
                </button>
              </div>

              {/* Tab Content */}
              {loadingDetails ? (
                <div className="flex items-center gap-2 py-8 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                  Loading on-chain balances and expenses...
                </div>
              ) : activeTab === "balances" ? (
                <DebtSimplificationPanel
                  group={selectedGroup}
                  balances={balances}
                  plan={plan}
                  receipts={receipts}
                  onSettled={(txHash) => {
                    setTxNotice({
                      label: "Direct settlement",
                      txHash,
                    });
                    void loadGroupDetails(selectedGroup.id);
                  }}
                />
              ) : activeTab === "add-expense" ? (
                <AddExpenseForm
                  group={selectedGroup}
                  onRecorded={(txHash) => {
                    setTxNotice({
                      label: "Expense recorded",
                      txHash,
                    });
                    setActiveTab("balances");
                    void loadGroupDetails(selectedGroup.id);
                  }}
                />
              ) : (
                <div className="space-y-3">
                  {expenses.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No expenses recorded yet in this group.
                    </p>
                  ) : (
                    expenses.map((exp) => {
                      const tok = getTokenMeta(selectedGroup.settlementToken);
                      return (
                        <div
                          key={exp.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="text-sm font-semibold text-white">
                                {exp.description}
                              </span>
                              <p className="text-xs text-slate-400">
                                Paid by{" "}
                                <span className="font-mono text-slate-200">
                                  {shortenAddress(exp.payer, 5)}
                                </span>
                              </p>
                            </div>
                            <span className="font-mono text-sm font-bold text-indigo-300">
                              {formatTokenAmount(exp.totalAmount, tok.decimals)}{" "}
                              {tok.symbol}
                            </span>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {exp.participants.map((p, idx) => (
                              <span
                                key={p}
                                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300"
                              >
                                {shortenAddress(p, 4)}:{" "}
                                {formatTokenAmount(
                                  exp.shares[idx] ?? BigInt(0),
                                  tok.decimals
                                )}{" "}
                                {tok.symbol}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <CreateGroupModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(groupId, txHash) => {
          setTxNotice({ label: `Group #${groupId} created`, txHash });
          void loadGroups(groupId);
        }}
      />
    </div>
  );
}
