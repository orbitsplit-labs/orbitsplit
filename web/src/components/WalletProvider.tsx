"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { ORBITSPLIT_CONFIG } from "@/lib/config";
import { connectMetaMaskEvm, switchToBaseSepolia } from "@/lib/wallets/evm";
import {
  connectMetaMaskStellar,
  connectVarialWallet,
  signWithMetaMaskStellar,
  signWithVarial,
} from "@/lib/wallets/stellar";
import type { EvmWalletState, StellarWalletState } from "@/lib/wallets/types";

interface WalletContextValue {
  stellar: StellarWalletState;
  evm: EvmWalletState;
  isModalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  connectVarial: () => Promise<void>;
  connectMetaMaskStellarWallet: () => Promise<void>;
  disconnectStellar: () => void;
  signStellarTransaction: (xdr: string) => Promise<string>;
  connectMetaMaskEvmWallet: () => Promise<void>;
  switchEvmToBaseSepolia: () => Promise<void>;
  disconnectEvm: () => void;
}

const initialStellarState: StellarWalletState = {
  connected: false,
  kind: null,
  address: null,
  network: null,
  networkPassphrase: null,
  connecting: false,
  error: null,
};

const initialEvmState: EvmWalletState = {
  connected: false,
  kind: null,
  address: null,
  chainId: null,
  isExpectedChain: false,
  connecting: false,
  error: null,
};

const WalletContext = createContext<WalletContextValue | undefined>(undefined);

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unexpected wallet error";
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [stellar, setStellar] = useState<StellarWalletState>(initialStellarState);
  const [evm, setEvm] = useState<EvmWalletState>(initialEvmState);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const openModal = useCallback(() => setIsModalOpen(true), []);
  const closeModal = useCallback(() => setIsModalOpen(false), []);

  const connectVarial = useCallback(async () => {
    setStellar((prev) => ({ ...prev, connecting: true, error: null }));
    try {
      const res = await connectVarialWallet();
      setStellar({
        connected: true,
        kind: "varial",
        address: res.address,
        network: res.network,
        networkPassphrase: res.networkPassphrase,
        connecting: false,
        error: null,
      });
    } catch (err) {
      setStellar((prev) => ({
        ...prev,
        connecting: false,
        error: getErrorMessage(err),
      }));
    }
  }, []);

  const connectMetaMaskStellarWallet = useCallback(async () => {
    setStellar((prev) => ({ ...prev, connecting: true, error: null }));
    try {
      const res = await connectMetaMaskStellar();
      setStellar({
        connected: true,
        kind: "metamask-stellar",
        address: res.address,
        network: res.network,
        networkPassphrase: res.networkPassphrase,
        connecting: false,
        error: null,
      });
    } catch (err) {
      setStellar((prev) => ({
        ...prev,
        connecting: false,
        error: getErrorMessage(err),
      }));
    }
  }, []);

  const disconnectStellar = useCallback(() => {
    setStellar(initialStellarState);
  }, []);

  const signStellarTransaction = useCallback(
    async (xdr: string): Promise<string> => {
      if (!stellar.connected || !stellar.kind) {
        throw new Error("Connect a Stellar wallet before signing.");
      }
      const passphrase =
        stellar.networkPassphrase ?? ORBITSPLIT_CONFIG.stellarNetworkPassphrase;
      if (stellar.kind === "varial") {
        return signWithVarial(xdr, passphrase);
      }
      return signWithMetaMaskStellar(xdr, passphrase);
    },
    [stellar.connected, stellar.kind, stellar.networkPassphrase]
  );

  const connectMetaMaskEvmWallet = useCallback(async () => {
    setEvm((prev) => ({ ...prev, connecting: true, error: null }));
    try {
      const res = await connectMetaMaskEvm();
      setEvm({
        connected: true,
        kind: "metamask-evm",
        address: res.address,
        chainId: res.chainId,
        isExpectedChain: res.chainId === ORBITSPLIT_CONFIG.evmChainId,
        connecting: false,
        error: null,
      });
    } catch (err) {
      setEvm((prev) => ({
        ...prev,
        connecting: false,
        error: getErrorMessage(err),
      }));
    }
  }, []);

  const switchEvmToBaseSepolia = useCallback(async () => {
    setEvm((prev) => ({ ...prev, error: null }));
    try {
      const chainId = await switchToBaseSepolia();
      setEvm((prev) => ({
        ...prev,
        chainId,
        isExpectedChain: chainId === ORBITSPLIT_CONFIG.evmChainId,
      }));
    } catch (err) {
      setEvm((prev) => ({ ...prev, error: getErrorMessage(err) }));
    }
  }, []);

  const disconnectEvm = useCallback(() => {
    setEvm(initialEvmState);
  }, []);

  useEffect(() => {
    const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
    if (!ethereum?.on || !evm.connected) return;

    const handleAccountsChanged = (accounts: unknown) => {
      if (!Array.isArray(accounts) || accounts.length === 0) {
        setEvm(initialEvmState);
      } else {
        setEvm((prev) => ({ ...prev, address: String(accounts[0]) }));
      }
    };

    const handleChainChanged = (chainHex: unknown) => {
      const parsed = Number.parseInt(String(chainHex), 16);
      setEvm((prev) => ({
        ...prev,
        chainId: parsed,
        isExpectedChain: parsed === ORBITSPLIT_CONFIG.evmChainId,
      }));
    };

    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);

    return () => {
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [evm.connected]);

  return (
    <WalletContext.Provider
      value={{
        stellar,
        evm,
        isModalOpen,
        openModal,
        closeModal,
        connectVarial,
        connectMetaMaskStellarWallet,
        disconnectStellar,
        signStellarTransaction,
        connectMetaMaskEvmWallet,
        switchEvmToBaseSepolia,
        disconnectEvm,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallets(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallets must be used inside a WalletProvider");
  }
  return ctx;
}
