import { NextRequest, NextResponse } from "next/server";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

interface IrisV2Message {
  attestation?: string;
  message?: string;
  status?: string;
  eventNonce?: string;
  cctpVersion?: number;
}

interface IrisV2MessagesResponse {
  messages?: IrisV2Message[];
}

export async function GET(request: NextRequest) {
  const txHash = request.nextUrl.searchParams.get("txHash")?.trim() ?? "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return NextResponse.json(
      { error: "txHash must be a valid 32-byte 0x-prefixed EVM transaction hash." },
      { status: 400 }
    );
  }

  const sourceDomain = ORBITSPLIT_CONFIG.evmCctpDomain;

  try {
    const res = await fetch(
      `${ORBITSPLIT_CONFIG.circleIrisApiUrl}/v2/messages/${sourceDomain}?transactionHash=${txHash}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );

    if (res.status === 404) {
      return NextResponse.json({
        status: "pending_indexing",
        message: null,
        attestation: null,
      });
    }

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        {
          error: `Circle Iris messages endpoint returned ${res.status}: ${errText}`,
        },
        { status: 502 }
      );
    }

    const data = (await res.json()) as IrisV2MessagesResponse;
    const msg = data.messages?.[0];
    if (!msg) {
      return NextResponse.json({
        status: "pending_indexing",
        message: null,
        attestation: null,
      });
    }

    return NextResponse.json({
      status: msg.status ?? "pending_confirmations",
      message: msg.message ?? null,
      attestation: msg.attestation ?? null,
      eventNonce: msg.eventNonce ?? null,
      cctpVersion: msg.cctpVersion ?? 2,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to poll Circle Iris V2 attestation API.",
      },
      { status: 502 }
    );
  }
}
