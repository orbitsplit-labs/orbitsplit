"use client";

import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Wallet,
  X,
} from "lucide-react";
import { useWallets } from "@/components/WalletProvider";
import { ORBITSPLIT_CONFIG, shortenAddress } from "@/lib/config";

export function WalletModal() {
  const {
    stellar,
    evm,
    isModalOpen,
    closeModal,
    connectVarial,
    connectMetaMaskStellarWallet,
    disconnectStellar,
    connectMetaMaskEvmWallet,
    switchEvmToBaseSepolia,
    disconnectEvm,
  } = useWallets();

  if (!isModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Wallet className="h-5 w-5 text-indigo-400" />
            <h2
              id="wallet-modal-title"
              className="text-lg font-semibold text-white"
            >
              Connect Wallets
            </h2>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close wallet modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Stellar Wallet Section */}
          <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Stellar Wallet
                </h3>
                <p className="text-xs text-slate-400">
                  Required for groups, expenses, and Soroban settlement
                </p>
              </div>
              {stellar.connected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {stellar.network ?? "TESTNET"}
                </span>
              )}
            </div>

            {stellar.connected && stellar.address ? (
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2.5">
                <div>
                  <p className="font-mono text-sm text-slate-100">
                    {shortenAddress(stellar.address, 6)}
                  </p>
                  <p className="text-xs text-slate-400">
                    {stellar.kind === "varial"
                      ? "Varial (Freighter)"
                      : "MetaMask (Stellar Snap)"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={disconnectStellar}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={stellar.connecting}
                  onClick={() => void connectVarial()}
                  className="flex items-center justify-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2.5 text-sm font-medium text-indigo-200 transition hover:bg-indigo-500/20 disabled:opacity-50"
                >
                  {stellar.connecting && stellar.kind === null
                    ? "Connecting..."
                    : "Varial (Freighter)"}
                </button>
                <button
                  type="button"
                  disabled={stellar.connecting}
                  onClick={() => void connectMetaMaskStellarWallet()}
                  className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50"
                >
                  {stellar.connecting && stellar.kind === null
                    ? "Connecting..."
                    : "MetaMask (Stellar)"}
                </button>
              </div>
            )}

            {stellar.error && (
              <div className="mt-2.5 flex items-start gap-1.5 text-xs text-rose-400">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="space-y-1">
                  <p>{stellar.error}</p>
                  {stellar.error.toLowerCase().includes("not detected") && (
                    <a
                      href="https://www.varialwallet.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-indigo-300 underline hover:text-indigo-200"
                    >
                      Install Varial Wallet
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* EVM Wallet Section */}
          <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  EVM Wallet (Circle CCTP)
                </h3>
                <p className="text-xs text-slate-400">
                  Optional: settle from Base Sepolia (Chain{" "}
                  {ORBITSPLIT_CONFIG.evmChainId}) to Stellar
                </p>
              </div>
              {evm.connected && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    evm.isExpectedChain
                      ? "bg-cyan-500/10 text-cyan-400"
                      : "bg-amber-500/10 text-amber-400"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Chain {evm.chainId}
                </span>
              )}
            </div>

            {evm.connected && evm.address ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2.5">
                  <div>
                    <p className="font-mono text-sm text-slate-100">
                      {shortenAddress(evm.address, 6)}
                    </p>
                    <p className="text-xs text-slate-400">MetaMask EVM</p>
                  </div>
                  <button
                    type="button"
                    onClick={disconnectEvm}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
                  >
                    Disconnect
                  </button>
                </div>

                {!evm.isExpectedChain && (
                  <button
                    type="button"
                    onClick={() => void switchEvmToBaseSepolia()}
                    className="w-full rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
                  >
                    Switch to Base Sepolia (Chain {ORBITSPLIT_CONFIG.evmChainId})
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={evm.connecting}
                onClick={() => void connectMetaMaskEvmWallet()}
                className="w-full rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2.5 text-sm font-medium text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
              >
                {evm.connecting ? "Connecting..." : "Connect MetaMask (EVM)"}
              </button>
            )}

            {evm.error && (
              <p className="mt-2.5 flex items-start gap-1.5 text-xs text-rose-400">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{evm.error}</span>
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
