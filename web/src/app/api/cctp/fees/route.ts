import { NextResponse } from "next/server";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

interface IrisFeeRecord {
  finalityThreshold?: number;
  minimumFee?: number;
}

export async function GET() {
  const sourceDomain = ORBITSPLIT_CONFIG.evmCctpDomain;
  const destinationDomain = ORBITSPLIT_CONFIG.stellarCctpDomain;

  try {
    const res = await fetch(
      `${ORBITSPLIT_CONFIG.circleIrisApiUrl}/v2/burn/USDC/fees/${sourceDomain}/${destinationDomain}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        {
          error: `Circle Iris fees endpoint returned ${res.status}: ${errText}`,
        },
        { status: 502 }
      );
    }

    const raw = (await res.json()) as IrisFeeRecord[];
    const fees = Array.isArray(raw)
      ? raw.map((item) => ({
          finalityThreshold: Number(item.finalityThreshold ?? 2000),
          minimumFee: Number(item.minimumFee ?? 0),
        }))
      : [];

    return NextResponse.json({
      sourceDomain,
      destinationDomain,
      fees,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to reach Circle Iris V2 fees API.",
      },
      { status: 502 }
    );
  }
}
