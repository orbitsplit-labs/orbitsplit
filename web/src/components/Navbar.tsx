"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Orbit, Wallet } from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import { shortenAddress } from "@/lib/config";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/groups", label: "Groups" },
  { href: "/settle", label: "Settle" },
];

export function Navbar() {
  const pathname = usePathname();
  const { stellar, evm, openModal } = useWallets();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/20">
              <Orbit className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-base font-bold tracking-tight text-white">
                OrbitSplit
              </span>
              <span className="block text-[11px] text-slate-400">
                Stellar Testnet
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {stellar.connected && stellar.address && (
            <span className="hidden rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-300 md:inline-block">
              {shortenAddress(stellar.address)}
            </span>
          )}
          {evm.connected && evm.address && (
            <span className="hidden rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs text-cyan-300 md:inline-block">
              {shortenAddress(evm.address)}
            </span>
          )}

          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
          >
            <Wallet className="h-4 w-4" />
            <span>
              {stellar.connected || evm.connected ? "Wallets" : "Connect Wallet"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
