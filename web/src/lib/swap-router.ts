import {
  Asset,
  BASE_FEE,
  FeeBumpTransaction,
  Horizon,
  Memo,
  Operation,
  Transaction,
  TransactionBuilder,
  rpc,
} from "@stellar/stellar-sdk";
import {
  ORBITSPLIT_CONFIG,
  TESTNET_SWAP_ASSETS,
  type TokenMeta,
  formatTokenAmount,
} from "@/lib/config";

export type RoutingEngine = "soroswap" | "horizon-sdex";
export type PreferredEngine = "auto" | RoutingEngine;

export interface SwapHealthStatus {
  reachable: boolean;
  apiKeyConfigured: boolean;
  network: string;
  activeProtocols: string[];
  mainnetProtocols: string[];
}

export interface WalletAssetBalance {
  symbol: string;
  contractId: string;
  assetCode: string;
  assetIssuer?: string;
  balanceStroops: bigint;
  formattedBalance: string;
  hasTrustline: boolean;
}

export interface SwapRouteStep {
  protocol: string;
  percent: string;
  path: string[];
}

export interface HorizonPathHop {
  assetType: string;
  assetCode?: string;
  assetIssuer?: string;
}

export interface SwapQuote {
  engine: RoutingEngine;
  engineNote?: string;
  sourceAsset: TokenMeta;
  destAsset: TokenMeta;
  amountIn: bigint;
  maxAmountIn: bigint;
  amountOut: bigint;
  slippageBps: number;
  priceImpactPct?: string;
  routePlan: SwapRouteStep[];
  horizonPathAssets?: HorizonPathHop[];
  rawSoroswapQuote?: unknown;
}

interface HorizonStrictReceiveRecord {
  source_asset_type: string;
  source_asset_code?: string;
  source_asset_issuer?: string;
  source_amount: string;
  destination_amount: string;
  path: Array<{
    asset_type: string;
    asset_code?: string;
    asset_issuer?: string;
  }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decimalToStroops(value: string, decimals = 7): bigint {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid decimal balance "${value}".`);
  }
  const [whole, frac = ""] = trimmed.split(".");
  const normalizedFrac = frac.slice(0, decimals).padEnd(decimals, "0");
  return (
    BigInt(whole) * BigInt(10) ** BigInt(decimals) + BigInt(normalizedFrac)
  );
}

/**
 * Converts OrbitSplit `TokenMeta` into a Stellar Classic `Asset` for SDEX operations.
 */
export function toClassicAsset(meta: TokenMeta): Asset {
  if (meta.assetType === "native") {
    return Asset.native();
  }
  if (meta.assetIssuer) {
    return new Asset(meta.symbol, meta.assetIssuer);
  }
  throw new Error(
    `Token ${meta.symbol} lacks classic Stellar issuer metadata for SDEX routing.`
  );
}

function hopToAsset(hop: HorizonPathHop): Asset {
  if (hop.assetType === "native") {
    return Asset.native();
  }
  if (!hop.assetCode || !hop.assetIssuer) {
    throw new Error("Invalid intermediate path asset from Horizon.");
  }
  return new Asset(hop.assetCode, hop.assetIssuer);
}

/**
 * Computes ceiling max input amount with slippage tolerance in basis points.
 */
export function applyMaxSlippage(amountIn: bigint, slippageBps: number): bigint {
  return (
    (amountIn * BigInt(10_000 + slippageBps) + BigInt(9_999)) / BigInt(10_000)
  );
}

/**
 * Queries server-side Soroswap health & protocol availability.
 */
export async function fetchSwapHealth(): Promise<SwapHealthStatus> {
  const res = await fetch("/api/soroswap/health", { cache: "no-store" });
  if (!res.ok) {
    return {
      reachable: false,
      apiKeyConfigured: false,
      network: ORBITSPLIT_CONFIG.stellarNetwork,
      activeProtocols: ["soroswap", "sdex"],
      mainnetProtocols: ["soroswap", "aqua", "sushi", "comet", "curve", "sdex"],
    };
  }
  return (await res.json()) as SwapHealthStatus;
}

/**
 * Reads live Horizon balances and trustline status for all swap-supported assets.
 */
export async function fetchStellarBalances(
  accountId: string
): Promise<WalletAssetBalance[]> {
  const server = new Horizon.Server(ORBITSPLIT_CONFIG.stellarHorizonUrl);
  let accountBalances: Horizon.HorizonApi.BalanceLine[] = [];

  try {
    const account = await server.loadAccount(accountId);
    accountBalances = account.balances;
  } catch (err) {
    const status =
      err &&
      typeof err === "object" &&
      "response" in err &&
      (err as { response?: { status?: number } }).response?.status;
    if (status !== 404) {
      throw err;
    }
    return TESTNET_SWAP_ASSETS.map((asset) => ({
      symbol: asset.symbol,
      contractId: asset.contractId,
      assetCode: asset.symbol,
      assetIssuer: asset.assetIssuer,
      balanceStroops: BigInt(0),
      formattedBalance: "0",
      hasTrustline: asset.assetType === "native",
    }));
  }

  return TESTNET_SWAP_ASSETS.map((asset) => {
    const match = accountBalances.find((line) => {
      if (asset.assetType === "native") {
        return line.asset_type === "native";
      }
      return (
        "asset_code" in line &&
        "asset_issuer" in line &&
        line.asset_code === asset.symbol &&
        line.asset_issuer === asset.assetIssuer
      );
    });

    const stroops = match
      ? decimalToStroops(match.balance, asset.decimals)
      : BigInt(0);

    return {
      symbol: asset.symbol,
      contractId: asset.contractId,
      assetCode: asset.symbol,
      assetIssuer: asset.assetIssuer,
      balanceStroops: stroops,
      formattedBalance: formatTokenAmount(stroops, asset.decimals),
      hasTrustline: Boolean(match),
    };
  });
}

/**
 * Fetches a live strict-receive SDEX path-payment quote from Stellar Horizon.
 */
export async function fetchHorizonStrictReceiveQuote(params: {
  sourceAsset: TokenMeta;
  destAsset: TokenMeta;
  destAmount: bigint;
  slippageBps: number;
  engineNote?: string;
}): Promise<SwapQuote> {
  const { sourceAsset, destAsset, destAmount, slippageBps, engineNote } = params;
  const search = new URLSearchParams();

  if (destAsset.assetType === "native") {
    search.set("destination_asset_type", "native");
  } else {
    if (!destAsset.assetIssuer) {
      throw new Error(
        `Destination asset ${destAsset.symbol} has no classic issuer for SDEX.`
      );
    }
    search.set(
      "destination_asset_type",
      destAsset.assetType ?? "credit_alphanum4"
    );
    search.set("destination_asset_code", destAsset.symbol);
    search.set("destination_asset_issuer", destAsset.assetIssuer);
  }

  search.set(
    "destination_amount",
    formatTokenAmount(destAmount, destAsset.decimals)
  );

  if (sourceAsset.assetType === "native") {
    search.set("source_assets", "native");
  } else {
    if (!sourceAsset.assetIssuer) {
      throw new Error(
        `Source asset ${sourceAsset.symbol} has no classic issuer for SDEX.`
      );
    }
    search.set(
      "source_assets",
      `${sourceAsset.symbol}:${sourceAsset.assetIssuer}`
    );
  }

  const res = await fetch(
    `${ORBITSPLIT_CONFIG.stellarHorizonUrl}/paths/strict-receive?${search.toString()}`,
    { cache: "no-store" }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Horizon path query failed (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as {
    _embedded?: { records?: HorizonStrictReceiveRecord[] };
  };
  const records = json._embedded?.records ?? [];
  if (records.length === 0) {
    throw new Error(
      `No live Stellar SDEX liquidity path found for ${sourceAsset.symbol} -> ${destAsset.symbol} at this amount.`
    );
  }

  let best = records[0];
  let bestIn = decimalToStroops(best.source_amount, sourceAsset.decimals);
  for (const rec of records.slice(1)) {
    const candidateIn = decimalToStroops(rec.source_amount, sourceAsset.decimals);
    if (candidateIn > BigInt(0) && (bestIn === BigInt(0) || candidateIn < bestIn)) {
      best = rec;
      bestIn = candidateIn;
    }
  }

  if (bestIn <= BigInt(0)) {
    bestIn = BigInt(1);
  }

  const maxAmountIn = applyMaxSlippage(bestIn, slippageBps);
  const intermediateCodes = best.path.map((hop) =>
    hop.asset_type === "native" ? "XLM" : (hop.asset_code ?? "ASSET")
  );

  return {
    engine: "horizon-sdex",
    engineNote,
    sourceAsset,
    destAsset,
    amountIn: bestIn,
    maxAmountIn,
    amountOut: destAmount,
    slippageBps,
    routePlan: [
      {
        protocol: "sdex",
        percent: "100",
        path: [sourceAsset.symbol, ...intermediateCodes, destAsset.symbol],
      },
    ],
    horizonPathAssets: best.path.map((hop) => ({
      assetType: hop.asset_type,
      assetCode: hop.asset_code,
      assetIssuer: hop.asset_issuer,
    })),
  };
}

/**
 * Fetches the best Stellar swap quote using Soroswap Aggregator (when configured)
 * with automatic fallback to live Horizon SDEX path payments.
 */
export async function fetchBestSwapQuote(params: {
  sourceAsset: TokenMeta;
  destAsset: TokenMeta;
  destAmount: bigint;
  slippageBps: number;
  preferredEngine?: PreferredEngine;
  protocols?: string[];
}): Promise<SwapQuote> {
  const {
    sourceAsset,
    destAsset,
    destAmount,
    slippageBps,
    preferredEngine = "auto",
    protocols,
  } = params;

  if (sourceAsset.contractId === destAsset.contractId) {
    throw new Error("Source and settlement assets must be different.");
  }
  if (destAmount <= BigInt(0)) {
    throw new Error("Settlement amount must be greater than zero.");
  }
  if (!Number.isInteger(slippageBps) || slippageBps < 1 || slippageBps > 1000) {
    throw new Error("Slippage tolerance must be between 1 and 1000 bps.");
  }

  if (preferredEngine === "horizon-sdex") {
    return fetchHorizonStrictReceiveQuote({
      sourceAsset,
      destAsset,
      destAmount,
      slippageBps,
    });
  }

  const res = await fetch("/api/soroswap/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      assetIn: sourceAsset.contractId,
      assetOut: destAsset.contractId,
      amount: destAmount.toString(),
      tradeType: "EXACT_OUT",
      slippageBps,
      protocols,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (res.status === 503 && data.code === "SOROSWAP_KEY_NOT_CONFIGURED") {
    if (preferredEngine === "soroswap") {
      throw new Error(
        "SOROSWAP_API_KEY is not configured in web/.env.local. Switch routing mode to Auto or Stellar SDEX."
      );
    }
    return fetchHorizonStrictReceiveQuote({
      sourceAsset,
      destAsset,
      destAmount,
      slippageBps,
      engineNote:
        "Routed via live Stellar SDEX path payment. Set SOROSWAP_API_KEY in web/.env.local to enable multi-AMM Soroswap Aggregator routing.",
    });
  }

  if (!res.ok) {
    const errMsg =
      typeof data.message === "string"
        ? data.message
        : typeof data.error === "string"
          ? data.error
          : `Soroswap quote failed (${res.status})`;

    if (preferredEngine === "auto") {
      return fetchHorizonStrictReceiveQuote({
        sourceAsset,
        destAsset,
        destAmount,
        slippageBps,
        engineNote: `Soroswap quote unavailable (${errMsg}); routed via live Stellar SDEX.`,
      });
    }
    throw new Error(errMsg);
  }

  const rawAmountIn = data.amountIn ?? data.amount_in;
  const rawAmountOut = data.amountOut ?? data.amount ?? destAmount.toString();
  if (rawAmountIn === undefined || rawAmountIn === null) {
    throw new Error("Soroswap quote response did not include amountIn.");
  }

  const amountIn = BigInt(String(rawAmountIn));
  const amountOut = BigInt(String(rawAmountOut));
  const rawThreshold = data.otherAmountThreshold;
  const maxAmountIn =
    rawThreshold !== undefined && rawThreshold !== null
      ? BigInt(String(rawThreshold))
      : applyMaxSlippage(amountIn, slippageBps);

  const rawPlan = Array.isArray(data.routePlan) ? data.routePlan : [];
  const routePlan: SwapRouteStep[] = rawPlan.map((step) => {
    const stepObj = step as {
      percent?: unknown;
      swapInfo?: { protocol?: unknown; path?: unknown };
    };
    const pathArr = Array.isArray(stepObj.swapInfo?.path)
      ? stepObj.swapInfo.path.map(String)
      : [sourceAsset.symbol, destAsset.symbol];
    return {
      protocol: String(stepObj.swapInfo?.protocol ?? data.platform ?? "soroswap"),
      percent: String(stepObj.percent ?? "100"),
      path: pathArr,
    };
  });

  if (routePlan.length === 0) {
    routePlan.push({
      protocol: String(data.platform ?? "soroswap"),
      percent: "100",
      path: [sourceAsset.symbol, destAsset.symbol],
    });
  }

  return {
    engine: "soroswap",
    sourceAsset,
    destAsset,
    amountIn,
    maxAmountIn,
    amountOut,
    slippageBps,
    priceImpactPct:
      data.priceImpactPct !== undefined ? String(data.priceImpactPct) : undefined,
    routePlan,
    rawSoroswapQuote: data,
  };
}

/**
 * Builds an unsigned Stellar transaction XDR that swaps and delivers `quote.amountOut`
 * of `quote.destAsset` directly to `to`.
 */
export async function buildSwapTransactionXdr(params: {
  quote: SwapQuote;
  from: string;
  to: string;
}): Promise<string> {
  const { quote, from, to } = params;

  if (quote.engine === "soroswap") {
    const res = await fetch("/api/soroswap/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quote: quote.rawSoroswapQuote,
        from,
        to,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      xdr?: string;
      error?: string;
      message?: string;
    };
    if (!res.ok || !data.xdr) {
      throw new Error(
        data.message ?? data.error ?? `Soroswap build failed (${res.status}).`
      );
    }
    return data.xdr;
  }

  const horizon = new Horizon.Server(ORBITSPLIT_CONFIG.stellarHorizonUrl);
  const account = await horizon.loadAccount(from);
  const sendAsset = toClassicAsset(quote.sourceAsset);
  const destAsset = toClassicAsset(quote.destAsset);
  const path = (quote.horizonPathAssets ?? []).map(hopToAsset);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: ORBITSPLIT_CONFIG.stellarNetworkPassphrase,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset,
        sendMax: formatTokenAmount(quote.maxAmountIn, quote.sourceAsset.decimals),
        destination: to,
        destAsset,
        destAmount: formatTokenAmount(quote.amountOut, quote.destAsset.decimals),
        path,
      })
    )
    .addMemo(Memo.text("OrbitSplit Swap"))
    .setTimeout(60)
    .build();

  return tx.toXDR();
}

function isSorobanTransaction(tx: Transaction | FeeBumpTransaction): boolean {
  const inner = "innerTransaction" in tx ? tx.innerTransaction : tx;
  return inner.operations.some(
    (op) =>
      op.type === "invokeHostFunction" ||
      op.type === "extendFootprintTtl" ||
      op.type === "restoreFootprint"
  );
}

function formatHorizonSubmitError(err: unknown): string {
  if (err && typeof err === "object" && "response" in err) {
    const data = (
      err as {
        response?: {
          data?: {
            extras?: {
              result_codes?: { transaction?: string; operations?: string[] };
            };
          };
        };
      }
    ).response?.data;
    const codes = data?.extras?.result_codes;
    if (codes) {
      const opCodes = codes.operations?.join(", ") ?? "";
      if (opCodes.includes("op_over_sendmax")) {
        return "Swap exceeded slippage tolerance (op_over_sendmax). Increase slippage or refresh quote.";
      }
      if (opCodes.includes("op_underfunded")) {
        return "Insufficient source asset balance for this swap (op_underfunded).";
      }
      if (opCodes.includes("op_no_trust")) {
        return "Destination or source account lacks a trustline for this asset (op_no_trust).";
      }
      if (opCodes.includes("op_no_destination")) {
        return "Creditor Stellar account does not exist on Testnet (op_no_destination).";
      }
      return `Stellar transaction failed: ${codes.transaction ?? ""} [${opCodes}]`;
    }
  }
  return err instanceof Error ? err.message : "Failed to submit swap transaction.";
}

/**
 * Submits a signed swap transaction to Soroban RPC (for Soroswap AMM routes)
 * or Horizon (for Classic SDEX path payments).
 */
export async function submitSignedStellarSwap(
  signedXdr: string
): Promise<{ txHash: string }> {
  const parsed = TransactionBuilder.fromXDR(
    signedXdr,
    ORBITSPLIT_CONFIG.stellarNetworkPassphrase
  );

  if (isSorobanTransaction(parsed)) {
    const server = new rpc.Server(ORBITSPLIT_CONFIG.stellarRpcUrl);
    const sendResp = await server.sendTransaction(parsed);
    if (sendResp.status === "ERROR") {
      throw new Error(`Soroban swap rejected (${sendResp.hash}).`);
    }

    for (let attempt = 0; attempt < 25; attempt++) {
      const txResp = await server.getTransaction(sendResp.hash);
      if (txResp.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return { txHash: sendResp.hash };
      }
      if (txResp.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new Error(`Soroban swap transaction ${sendResp.hash} failed.`);
      }
      await sleep(1200);
    }

    throw new Error(
      `Timed out waiting for Soroban swap ${sendResp.hash} confirmation.`
    );
  }

  const horizon = new Horizon.Server(ORBITSPLIT_CONFIG.stellarHorizonUrl);
  try {
    const resp = await horizon.submitTransaction(parsed);
    return { txHash: resp.hash };
  } catch (err) {
    throw new Error(formatHorizonSubmitError(err));
  }
}
