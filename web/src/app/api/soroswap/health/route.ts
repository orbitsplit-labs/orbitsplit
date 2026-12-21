import { NextResponse } from "next/server";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

interface SoroswapHealthPayload {
  status?: {
    reachable?: boolean;
    indexer?: {
      testnet?: string[];
      mainnet?: string[];
    };
  };
}

const DEFAULT_MAINNET_PROTOCOLS = [
  "soroswap",
  "aqua",
  "sushi",
  "comet",
  "curve",
  "sdex",
];
const DEFAULT_TESTNET_PROTOCOLS = ["soroswap", "sdex"];

export async function GET() {
  const apiKeyConfigured = Boolean(process.env.SOROSWAP_API_KEY?.trim());
  const network = ORBITSPLIT_CONFIG.stellarNetwork;

  try {
    const res = await fetch(`${ORBITSPLIT_CONFIG.soroswapApiUrl}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return NextResponse.json({
        reachable: false,
        apiKeyConfigured,
        network,
        activeProtocols:
          network === "mainnet"
            ? DEFAULT_MAINNET_PROTOCOLS
            : DEFAULT_TESTNET_PROTOCOLS,
        mainnetProtocols: DEFAULT_MAINNET_PROTOCOLS,
      });
    }

    const data = (await res.json()) as SoroswapHealthPayload;
    const testnetProtocols =
      data.status?.indexer?.testnet ?? DEFAULT_TESTNET_PROTOCOLS;
    const mainnetProtocols =
      data.status?.indexer?.mainnet ?? DEFAULT_MAINNET_PROTOCOLS;

    return NextResponse.json({
      reachable: Boolean(data.status?.reachable ?? true),
      apiKeyConfigured,
      network,
      activeProtocols:
        network === "mainnet" ? mainnetProtocols : testnetProtocols,
      mainnetProtocols,
    });
  } catch {
    return NextResponse.json({
      reachable: false,
      apiKeyConfigured,
      network,
      activeProtocols:
        network === "mainnet"
          ? DEFAULT_MAINNET_PROTOCOLS
          : DEFAULT_TESTNET_PROTOCOLS,
      mainnetProtocols: DEFAULT_MAINNET_PROTOCOLS,
    });
  }
}
