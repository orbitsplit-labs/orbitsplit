import { Layers } from "lucide-react";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

export default function GroupsPage() {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
          <Layers className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-bold text-white">
            Groups &amp; Expense Logging
          </h1>
          <p className="text-sm text-slate-400">
            Wired to Soroban contract{" "}
            <span className="font-mono text-indigo-300">
              {ORBITSPLIT_CONFIG.settlementContractId}
            </span>
          </p>
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-300">
        Group creation, equal/custom expense logging, and deterministic net-debt
        simplification UI will be wired here in the next milestone.
      </p>
    </div>
  );
}
