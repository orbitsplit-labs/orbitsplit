"use client";

import { Suspense, useState } from "react";
import { Coins, Globe, Loader2, Repeat } from "lucide-react";
import { StellarSwapSettler } from "@/components/settle/StellarSwapSettler";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

type SettleRail = "stellar-swap" | "circle-cctp";

export default function SettlePage() {
  const [rail, setRail] = useState<SettleRail>("stellar-swap");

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
        <Suspense
          fallback={
            <div className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              Loading Stellar swap settler...
            </div>
          }
        >
          <StellarSwapSettler />
        </Suspense>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 space-y-3">
          <h2 className="text-base font-semibold text-white">
            Circle CCTP Cross-Chain Settlement (Domain{" "}
            {ORBITSPLIT_CONFIG.stellarCctpDomain})
          </h2>
          <p className="text-sm text-slate-300">
            Cross-chain Base Sepolia (Chain {ORBITSPLIT_CONFIG.evmChainId})
            &rarr; Stellar USDC settlement via Circle CCTP{" "}
            <code className="text-cyan-300">depositForBurn</code>, Iris
            attestation polling, and Stellar{" "}
            <code className="text-cyan-300">CctpForwarder</code> minting will
            be wired here in the next milestone.
          </p>
        </div>
      )}
    </div>
  );
}
