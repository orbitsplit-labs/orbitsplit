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
  stellarCctpForwarder:
    "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
  stellarMessageTransmitter:
    "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
  stellarTokenMessengerMinter:
    "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
  stellarUsdcContractId:
    "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  soroswapApiUrl:
    process.env.NEXT_PUBLIC_SOROSWAP_API_URL ?? "https://api.soroswap.finance",
  evmChainId: Number(process.env.NEXT_PUBLIC_EVM_CHAIN_ID ?? "84532"),
  evmChainIdHex: "0x14a34",
  evmRpcUrl: process.env.NEXT_PUBLIC_EVM_RPC_URL ?? "https://sepolia.base.org",
  evmCctpDomain: 6,
  evmUsdcAddress: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  evmTokenMessengerV2Address: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
  evmExplorerUrl: "https://sepolia.basescan.org",
  circleIrisApiUrl:
    process.env.NEXT_PUBLIC_CIRCLE_IRIS_API_URL ??
    "https://iris-api-sandbox.circle.com",
} as const;

export interface TokenMeta {
  symbol: string;
  name: string;
  contractId: string;
  decimals: number;
  assetType?: "native" | "credit_alphanum4" | "credit_alphanum12";
  assetIssuer?: string;
  isSettlementToken?: boolean;
}

export const TESTNET_TOKENS: readonly TokenMeta[] = [
  {
    symbol: "XLM",
    name: "Stellar Lumens (Native SAC)",
    contractId: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    decimals: 7,
    assetType: "native",
    isSettlementToken: true,
  },
  {
    symbol: "USDC",
    name: "Circle USDC (Testnet SAC)",
    contractId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    decimals: 7,
    assetType: "credit_alphanum4",
    assetIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    isSettlementToken: true,
  },
];

export const TESTNET_SWAP_ASSETS: readonly TokenMeta[] = [
  ...TESTNET_TOKENS,
  {
    symbol: "EURC",
    name: "Circle EURC (Testnet)",
    contractId: "CCUUDM434BMZMYWYDITHFXHDMIVTGGD6T2I5UKNX5BSLXLW7HVR4MCGZ",
    decimals: 7,
    assetType: "credit_alphanum4",
    assetIssuer: "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",
    isSettlementToken: false,
  },
];

export const DEFAULT_SLIPPAGE_BPS = 50;
export const SLIPPAGE_PRESETS_BPS = [25, 50, 100, 200] as const;

export const PROTOCOL_LABELS: Record<string, string> = {
  soroswap: "Soroswap",
  curve: "Curve",
  sushi: "Sushi",
  aqua: "Aquarius",
  comet: "Comet",
  sdex: "Stellar SDEX",
};

/**
 * Looks up a swap-supported asset by its Stellar contract ID.
 */
export function getSwapAssetByContractId(
  contractId: string
): TokenMeta | undefined {
  return TESTNET_SWAP_ASSETS.find((t) => t.contractId === contractId);
}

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
  const known = TESTNET_SWAP_ASSETS.find((t) => t.contractId === contractId);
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

/**
 * Builds a BaseScan Sepolia transaction URL.
 */
export function evmExplorerTxUrl(txHash: string): string {
  return `${ORBITSPLIT_CONFIG.evmExplorerUrl}/tx/${txHash}`;
}
