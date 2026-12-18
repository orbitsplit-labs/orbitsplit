/**
 * Runtime network & contract configuration for OrbitSplit.
 * Values default to the verified Stellar Testnet & Base Sepolia registry in `config/networks.json`.
 */
export const ORBITSPLIT_CONFIG = {
  stellarNetwork: process.env.NEXT_PUBLIC_STELLAR_NETWORK ?? "testnet",
  stellarRpcUrl:
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org",
  stellarHorizonUrl: "https://horizon-testnet.stellar.org",
  stellarNetworkPassphrase: "Test SDF Network ; September 2015",
  settlementContractId:
    process.env.NEXT_PUBLIC_SETTLEMENT_CONTRACT_ID ??
    "CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT",
  stellarCctpDomain: 27,
  soroswapApiUrl:
    process.env.NEXT_PUBLIC_SOROSWAP_API_URL ?? "https://api.soroswap.finance",
  evmChainId: Number(process.env.NEXT_PUBLIC_EVM_CHAIN_ID ?? "84532"),
  evmChainIdHex: "0x14a34",
  evmRpcUrl: process.env.NEXT_PUBLIC_EVM_RPC_URL ?? "https://sepolia.base.org",
  circleIrisApiUrl:
    process.env.NEXT_PUBLIC_CIRCLE_IRIS_API_URL ??
    "https://iris-api-sandbox.circle.com",
} as const;

/**
 * Truncates a Stellar (`G...` / `C...`) or EVM (`0x...`) address for compact UI display.
 */
export function shortenAddress(addr: string, chars = 4): string {
  if (!addr || addr.length <= chars * 2 + 2) {
    return addr;
  }
  return `${addr.slice(0, chars + 2)}...${addr.slice(-chars)}`;
}
