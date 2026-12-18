export type StellarWalletKind = "varial" | "metamask-stellar";
export type EvmWalletKind = "metamask-evm";

export interface StellarWalletState {
  connected: boolean;
  kind: StellarWalletKind | null;
  address: string | null;
  network: string | null;
  networkPassphrase: string | null;
  connecting: boolean;
  error: string | null;
}

export interface EvmWalletState {
  connected: boolean;
  kind: EvmWalletKind | null;
  address: string | null;
  chainId: number | null;
  isExpectedChain: boolean;
  connecting: boolean;
  error: string | null;
}

export interface Eip1193RequestArgs {
  method: string;
  params?: unknown[] | Record<string, unknown>;
}

export interface Eip1193Provider {
  isMetaMask?: boolean;
  request: (args: Eip1193RequestArgs) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    listener: (...args: unknown[]) => void
  ) => void;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}
