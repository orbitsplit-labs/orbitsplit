"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Coins, Globe, Loader2, Repeat } from "lucide-react";
import { CircleCctpSettler } from "@/components/settle/CircleCctpSettler";
import { StellarSwapSettler } from "@/components/settle/StellarSwapSettler";

type SettleRail = "stellar-swap" | "circle-cctp";

function SettleContent() {
  const searchParams = useSearchParams();
  const qpRail = searchParams.get("rail");
  const [rail, setRail] = useState<SettleRail>(
    qpRail === "cctp" ? "circle-cctp" : "stellar-swap"
  );

  useEffect(() => {
    if (qpRail === "cctp") {
      setRail("circle-cctp");
    } else if (qpRail === "swap") {
      setRail("stellar-swap");
    }
  }, [qpRail]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Coins className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-white">
              Multi-Rail Settlement
            </h1>
            <p className="text-xs text-slate-400">
              Stellar Multi-Asset Swap &amp; Circle CCTP Cross-Chain Settlement
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setRail("stellar-swap")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              rail === "stellar-swap"
                ? "bg-cyan-600 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            Stellar Multi-Asset Swap
          </button>
          <button
            type="button"
            onClick={() => setRail("circle-cctp")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              rail === "circle-cctp"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Circle CCTP (Base &rarr; Stellar)
          </button>
        </div>
      </div>

      {rail === "stellar-swap" ? (
        <StellarSwapSettler />
      ) : (
        <CircleCctpSettler onSwitchToSwap={() => setRail("stellar-swap")} />
      )}
    </div>
  );
}

export default function SettlePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
          Loading settlement rails...
        </div>
      }
    >
      <SettleContent />
    </Suspense>
  );
}
