import { NextRequest, NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

interface BuildRequestBody {
  quote?: unknown;
  from?: string;
  to?: string;
}

export async function POST(request: NextRequest) {
  let body: BuildRequestBody;
  try {
    body = (await request.json()) as BuildRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const from = body.from?.trim() ?? "";
  const to = body.to?.trim() || from;

  if (!body.quote || typeof body.quote !== "object") {
    return NextResponse.json(
      { error: "quote object is required." },
      { status: 400 }
    );
  }

  if (!StrKey.isValidEd25519PublicKey(from)) {
    return NextResponse.json(
      { error: "from must be a valid Stellar public key (G...)." },
      { status: 400 }
    );
  }

  if (!StrKey.isValidEd25519PublicKey(to)) {
    return NextResponse.json(
      { error: "to must be a valid Stellar public key (G...)." },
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

  try {
    const upstream = await fetch(
      `${ORBITSPLIT_CONFIG.soroswapApiUrl}/quote/build?network=${encodeURIComponent(network)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          quote: body.quote,
          from,
          to,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      }
    );

    const payload = await upstream.json().catch(() => ({
      error: "Unexpected non-JSON response from Soroswap build API.",
    }));

    return NextResponse.json(payload, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to reach Soroswap build endpoint.",
      },
      { status: 502 }
    );
  }
}
