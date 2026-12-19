"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  Globe,
  Layers,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import { ORBITSPLIT_CONFIG, shortenAddress } from "@/lib/config";
import { fetchGroupCount } from "@/lib/settlement-client";

export default function HomePage() {
  const {
    stellar,
    evm,
    openModal,
    disconnectStellar,
    disconnectEvm,
    switchEvmToBaseSepolia,
  } = useWallets();
  const [groupCount, setGroupCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchGroupCount()
      .then((count) => {
        if (!cancelled) setGroupCount(count);
      })
      .catch(() => {
        if (!cancelled) setGroupCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/60 p-6 sm:p-8">
        <div className="max-w-3xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Soroban Settlement Contract Live on Stellar Testnet
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Chain- &amp; Stablecoin-Agnostic Group Settlement
          </h1>
          <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
            Split expenses in one shared target asset on Stellar and settle
            using <strong className="text-white">StellarDirect</strong>,{" "}
            <strong className="text-white">Soroswap Aggregator</strong>{" "}
            multi-asset swaps, or{" "}
            <strong className="text-white">Circle CCTP</strong> from Base
            Sepolia.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-800/80 pt-5 text-xs text-slate-300 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-950/60 p-3">
            <span className="block text-slate-400">Settlement Contract</span>
            <span className="mt-0.5 block font-mono text-indigo-300">
              {shortenAddress(ORBITSPLIT_CONFIG.settlementContractId, 8)}
            </span>
          </div>
          <div className="rounded-lg bg-slate-950/60 p-3">
            <span className="block text-slate-400">Stellar Network</span>
            <span className="mt-0.5 block font-medium text-white">
              Testnet (CCTP Domain {ORBITSPLIT_CONFIG.stellarCctpDomain}) &middot;{" "}
              {groupCount !== null ? `${groupCount} Groups` : "Live"}
            </span>
          </div>
          <div className="rounded-lg bg-slate-950/60 p-3">
            <span className="block text-slate-400">EVM Source Chain</span>
            <span className="mt-0.5 block font-medium text-white">
              Base Sepolia (Chain {ORBITSPLIT_CONFIG.evmChainId})
            </span>
          </div>
        </div>
      </section>

      {/* Connected Wallets */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Wallet Status</h2>
          <button
            type="button"
            onClick={openModal}
            className="text-sm font-medium text-indigo-400 hover:text-indigo-300"
          >
            Manage Wallets
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Stellar Wallet Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                  <Wallet className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-white">Stellar Wallet</h3>
                  <p className="text-xs text-slate-400">
                    Varial (Freighter) or MetaMask Stellar Snap
                  </p>
                </div>
              </div>
              {stellar.connected && (
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              )}
            </div>

            <div className="mt-4">
              {stellar.connected && stellar.address ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
                  <div>
                    <p className="font-mono text-sm text-white">
                      {shortenAddress(stellar.address, 6)}
                    </p>
                    <p className="text-xs text-slate-400">
                      {stellar.kind === "varial"
                        ? "Varial (Freighter)"
                        : "MetaMask Stellar"}{" "}
                      &middot; {stellar.network}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={disconnectStellar}
                    className="text-xs font-medium text-slate-400 hover:text-rose-300"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openModal}
                  className="w-full rounded-xl border border-indigo-500/40 bg-indigo-500/10 py-2.5 text-sm font-medium text-indigo-200 transition hover:bg-indigo-500/20"
                >
                  Connect Stellar Wallet
                </button>
              )}
            </div>
          </div>

          {/* EVM Wallet Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                  <Globe className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-white">
                    EVM Wallet (CCTP)
                  </h3>
                  <p className="text-xs text-slate-400">
                    MetaMask on Base Sepolia for cross-chain USDC
                  </p>
                </div>
              </div>
              {evm.connected && (
                <CheckCircle2 className="h-5 w-5 text-cyan-400" />
              )}
            </div>

            <div className="mt-4 space-y-2">
              {evm.connected && evm.address ? (
                <>
                  <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
                    <div>
                      <p className="font-mono text-sm text-white">
                        {shortenAddress(evm.address, 6)}
                      </p>
                      <p className="text-xs text-slate-400">
                        MetaMask EVM &middot; Chain {evm.chainId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={disconnectEvm}
                      className="text-xs font-medium text-slate-400 hover:text-rose-300"
                    >
                      Disconnect
                    </button>
                  </div>
                  {!evm.isExpectedChain && (
                    <button
                      type="button"
                      onClick={() => void switchEvmToBaseSepolia()}
                      className="w-full rounded-lg border border-amber-500/40 bg-amber-500/10 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                    >
                      Switch to Base Sepolia
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={openModal}
                  className="w-full rounded-xl border border-cyan-500/40 bg-cyan-500/10 py-2.5 text-sm font-medium text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  Connect MetaMask EVM
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Navigation Modules */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link
          href="/groups"
          className="group rounded-2xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-indigo-500/50 hover:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Layers className="h-5 w-5" />
            </span>
            <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-indigo-400" />
          </div>
          <h3 className="mt-4 font-semibold text-white">
            Groups &amp; Expenses
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            Create expense groups, log equal or custom splits, and inspect
            deterministic net-debt simplification.
          </p>
        </Link>

        <Link
          href="/settle"
          className="group rounded-2xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-cyan-500/50 hover:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Coins className="h-5 w-5" />
            </span>
            <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-cyan-400" />
          </div>
          <h3 className="mt-4 font-semibold text-white">
            Multi-Rail Settlement
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            Settle balances via Direct Stellar transfer, Soroswap Aggregator
            swaps, or Circle CCTP from Base Sepolia.
          </p>
        </Link>
      </section>
    </div>
  );
}
