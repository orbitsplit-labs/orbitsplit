import { NextRequest, NextResponse } from "next/server";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

interface QuoteRequestBody {
  assetIn?: string;
  assetOut?: string;
  amount?: string;
  slippageBps?: number;
  tradeType?: "EXACT_IN" | "EXACT_OUT";
  protocols?: string[];
}

export async function POST(request: NextRequest) {
  let body: QuoteRequestBody;
  try {
    body = (await request.json()) as QuoteRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const assetIn = body.assetIn?.trim();
  const assetOut = body.assetOut?.trim();
  const amount = body.amount?.trim();
  const slippageBps = Number(body.slippageBps ?? 50);
  const tradeType = body.tradeType ?? "EXACT_OUT";

  if (!assetIn || !assetOut || assetIn === assetOut) {
    return NextResponse.json(
      { error: "Distinct assetIn and assetOut are required." },
      { status: 400 }
    );
  }

  if (!amount || !/^[1-9]\d*$/.test(amount)) {
    return NextResponse.json(
      { error: "amount must be a positive integer string." },
      { status: 400 }
    );
  }

  if (!Number.isInteger(slippageBps) || slippageBps < 1 || slippageBps > 1000) {
    return NextResponse.json(
      { error: "slippageBps must be an integer between 1 and 1000." },
      { status: 400 }
    );
  }

  const apiKey = process.env.SOROSWAP_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        code: "SOROSWAP_KEY_NOT_CONFIGURED",
        error: "SOROSWAP_API_KEY is not configured on the server.",
        fallbackAvailable: true,
      },
      { status: 503 }
    );
  }

  const network = ORBITSPLIT_CONFIG.stellarNetwork;
  const defaultProtocols =
    network === "mainnet"
      ? ["soroswap", "curve", "sushi", "aqua", "comet", "sdex"]
      : ["soroswap", "sdex"];

  try {
    const upstream = await fetch(
      `${ORBITSPLIT_CONFIG.soroswapApiUrl}/quote?network=${encodeURIComponent(network)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          assetIn,
          assetOut,
          amount,
          tradeType,
          protocols:
            Array.isArray(body.protocols) && body.protocols.length > 0
              ? body.protocols
              : defaultProtocols,
          slippageBps,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      }
    );

    const payload = await upstream.json().catch(() => ({
      error: "Unexpected non-JSON response from Soroswap API.",
    }));

    return NextResponse.json(payload, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to reach Soroswap Aggregator API.",
      },
      { status: 502 }
    );
  }
}
