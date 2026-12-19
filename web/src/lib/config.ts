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

export interface TokenMeta {
  symbol: string;
  name: string;
  contractId: string;
  decimals: number;
}

export const TESTNET_TOKENS: readonly TokenMeta[] = [
  {
    symbol: "XLM",
    name: "Stellar Lumens (Native SAC)",
    contractId: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    decimals: 7,
  },
  {
    symbol: "USDC",
    name: "Circle USDC (Testnet SAC)",
    contractId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    decimals: 7,
  },
];

/**
 * Truncates a Stellar (`G...` / `C...`) or EVM (`0x...`) address for compact UI display.
 */
export function shortenAddress(addr: string, chars = 4): string {
  if (!addr || addr.length <= chars * 2 + 2) {
    return addr;
  }
  return `${addr.slice(0, chars + 2)}...${addr.slice(-chars)}`;
}

/**
 * Looks up metadata for a Stellar Asset Contract ID, falling back to a shortened symbol.
 */
export function getTokenMeta(contractId: string): TokenMeta {
  const known = TESTNET_TOKENS.find((t) => t.contractId === contractId);
  if (known) return known;
  return {
    symbol: shortenAddress(contractId, 4),
    name: "Custom Token",
    contractId,
    decimals: 7,
  };
}

/**
 * Formats an integer stroop/base-unit `bigint` amount into a human-readable decimal string.
 */
export function formatTokenAmount(amount: bigint, decimals = 7): string {
  const zero = BigInt(0);
  const negative = amount < zero;
  const abs = negative ? -amount : amount;
  const divisor = BigInt(10) ** BigInt(decimals);
  const whole = abs / divisor;
  const frac = abs % divisor;

  if (frac === zero) {
    return `${negative ? "-" : ""}${whole.toString()}`;
  }

  const paddedFrac = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole.toString()}.${paddedFrac}`;
}

/**
 * Parses a decimal string into exact `bigint` base units without floating-point rounding.
 */
export function parseTokenAmount(value: string, decimals = 7): bigint {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Amount is required.");
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error("Enter a valid positive number.");
  }

  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (fracPart.length > decimals) {
    throw new Error(`Maximum ${decimals} decimal places supported.`);
  }

  const paddedFrac = fracPart.padEnd(decimals, "0");
  const combined =
    BigInt(wholePart) * BigInt(10) ** BigInt(decimals) + BigInt(paddedFrac);
  if (combined <= BigInt(0)) {
    throw new Error("Amount must be greater than zero.");
  }
  return combined;
}

/**
 * Builds a Stellar Expert Testnet transaction URL.
 */
export function explorerTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}
