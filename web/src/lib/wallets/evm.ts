import { ORBITSPLIT_CONFIG } from "@/lib/config";

export interface EvmConnectionResult {
  address: string;
  chainId: number;
}

/**
 * Connects to MetaMask EVM (`window.ethereum`) and reads the active account + chain ID.
 */
export async function connectMetaMaskEvm(): Promise<EvmConnectionResult> {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!ethereum) {
    throw new Error(
      "MetaMask EVM provider was not detected. Please install MetaMask."
    );
  }

  const accounts = (await ethereum.request({
    method: "eth_requestAccounts",
  })) as string[];

  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error("No EVM accounts returned by MetaMask.");
  }

  const chainHex = (await ethereum.request({
    method: "eth_chainId",
  })) as string;

  return {
    address: accounts[0],
    chainId: Number.parseInt(chainHex, 16),
  };
}

/**
 * Switches MetaMask to Base Sepolia (Chain ID 84532), adding the network if missing.
 */
export async function switchToBaseSepolia(): Promise<number> {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!ethereum) {
    throw new Error("MetaMask EVM provider is unavailable.");
  }

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: ORBITSPLIT_CONFIG.evmChainIdHex }],
    });
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: number }).code
        : undefined;
    if (code === 4902) {
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: ORBITSPLIT_CONFIG.evmChainIdHex,
            chainName: "Base Sepolia",
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: [ORBITSPLIT_CONFIG.evmRpcUrl],
            blockExplorerUrls: ["https://sepolia.basescan.org"],
          },
        ],
      });
    } else {
      throw err;
    }
  }

  return ORBITSPLIT_CONFIG.evmChainId;
}
