import {
  getNetwork,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/varial-sdk";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

export const STELLAR_SNAP_ID = "npm:@stellar/metamask-stellar-snap";

export interface StellarConnectionResult {
  address: string;
  network: string;
  networkPassphrase: string;
}

function formatVarialError(error: unknown): string {
  if (!error) return "Unknown Stellar wallet error";
  if (typeof error === "string") return error;
  if (typeof error === "object" && "message" in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string" && msg.length > 0) return msg;
  }
  return "Stellar wallet request failed";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Checks whether Varial (formerly Freighter) is available, retrying once to wake
 * sleeping Manifest V3 extension service workers on first page interaction.
 */
async function detectVarialExtension(): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const status = await isConnected();
    if (status.error) {
      throw new Error(formatVarialError(status.error));
    }
    if (status.isConnected) {
      return;
    }
    if (attempt === 0) {
      await sleep(250);
    }
  }
  throw new Error(
    "Varial (Freighter) extension was not detected. Make sure it is installed, unlocked, and enabled for this site (or connect with MetaMask Stellar)."
  );
}

/**
 * Connects to Varial (formerly Freighter) browser extension.
 */
export async function connectVarialWallet(): Promise<StellarConnectionResult> {
  await detectVarialExtension();

  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error(
      access.error
        ? formatVarialError(access.error)
        : "Wallet access request was declined."
    );
  }

  const net = await getNetwork();
  if (net.error) {
    throw new Error(formatVarialError(net.error));
  }

  return {
    address: access.address,
    network: net.network || ORBITSPLIT_CONFIG.stellarNetwork.toUpperCase(),
    networkPassphrase:
      net.networkPassphrase || ORBITSPLIT_CONFIG.stellarNetworkPassphrase,
  };
}

/**
 * Signs a Soroban transaction XDR with Varial (formerly Freighter).
 */
export async function signWithVarial(
  xdr: string,
  networkPassphrase: string = ORBITSPLIT_CONFIG.stellarNetworkPassphrase
): Promise<string> {
  const result = await signTransaction(xdr, { networkPassphrase });
  if (result.error || !result.signedTxXdr) {
    throw new Error(
      result.error
        ? formatVarialError(result.error)
        : "Transaction signing was cancelled."
    );
  }
  return result.signedTxXdr;
}

/**
 * Connects to MetaMask's native Stellar Snap (`@stellar/metamask-stellar-snap`).
 */
export async function connectMetaMaskStellar(): Promise<StellarConnectionResult> {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!ethereum || !ethereum.isMetaMask) {
    throw new Error(
      "MetaMask was not detected. Install MetaMask to use the Stellar Snap."
    );
  }

  await ethereum.request({
    method: "wallet_requestSnaps",
    params: {
      [STELLAR_SNAP_ID]: {},
    },
  });

  const isTestnet = ORBITSPLIT_CONFIG.stellarNetwork === "testnet";
  const snapResponse = await ethereum.request({
    method: "wallet_invokeSnap",
    params: {
      snapId: STELLAR_SNAP_ID,
      request: {
        method: "getPublicKey",
        params: { testnet: isTestnet },
      },
    },
  });

  let address = "";
  if (typeof snapResponse === "string") {
    address = snapResponse;
  } else if (
    snapResponse &&
    typeof snapResponse === "object" &&
    "publicKey" in snapResponse
  ) {
    address = String((snapResponse as { publicKey: unknown }).publicKey);
  }

  if (!address) {
    throw new Error("MetaMask Stellar Snap did not return a public key.");
  }

  return {
    address,
    network: isTestnet ? "TESTNET" : "PUBLIC",
    networkPassphrase: ORBITSPLIT_CONFIG.stellarNetworkPassphrase,
  };
}

/**
 * Signs a Soroban transaction XDR using MetaMask's Stellar Snap.
 */
export async function signWithMetaMaskStellar(
  xdr: string,
  networkPassphrase: string = ORBITSPLIT_CONFIG.stellarNetworkPassphrase
): Promise<string> {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!ethereum) {
    throw new Error("MetaMask provider is unavailable.");
  }

  const result = await ethereum.request({
    method: "wallet_invokeSnap",
    params: {
      snapId: STELLAR_SNAP_ID,
      request: {
        method: "signTransaction",
        params: {
          transaction: xdr,
          networkPassphrase,
        },
      },
    },
  });

  if (typeof result === "string") return result;
  if (result && typeof result === "object" && "signedTxXdr" in result) {
    return String((result as { signedTxXdr: unknown }).signedTxXdr);
  }
  throw new Error("MetaMask Stellar Snap did not return a signed transaction.");
}
