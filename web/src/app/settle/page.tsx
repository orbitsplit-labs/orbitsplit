import { Coins } from "lucide-react";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

export default function SettlePage() {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
          <Coins className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-bold text-white">
            Multi-Rail Settlement
          </h1>
          <p className="text-sm text-slate-400">
            StellarDirect, Soroswap Aggregator, &amp; Circle CCTP (Domain{" "}
            {ORBITSPLIT_CONFIG.stellarCctpDomain})
          </p>
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-300">
        Multi-asset Stellar swap settlement via Soroswap Aggregator and
        cross-chain Base Sepolia &rarr; Stellar USDC settlement via Circle CCTP
        will be wired here in the upcoming milestones.
      </p>
    </div>
  );
}
