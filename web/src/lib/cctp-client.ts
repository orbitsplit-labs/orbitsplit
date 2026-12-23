import {
  BASE_FEE,
  Contract,
  StrKey,
  TransactionBuilder,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import {
  concatHex,
  decodeFunctionResult,
  encodeFunctionData,
  isHex,
  parseAbi,
  toHex,
} from "viem";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

export type CctpSpeedMode = "standard" | "fast";

export interface CctpFeeTier {
  finalityThreshold: number;
  minimumFee: number;
}

export interface EvmUsdcAccountState {
  balanceMicroUsdc: bigint;
  allowanceMicroUsdc: bigint;
}

export interface CctpAttestationPayload {
  status: string;
  message: string | null;
  attestation: string | null;
  eventNonce?: string | null;
}

export interface CctpBurnAmounts {
  targetMicroUsdc: bigint;
  maxFeeMicroUsdc: bigint;
  totalBurnMicroUsdc: bigint;
  minFinalityThreshold: number;
  feeBps: number;
}

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
]);

const TOKEN_MESSENGER_V2_ABI = parseAbi([
  "function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function bytesToHex(bytes: Uint8Array): `0x${string}` {
  let out = "0x";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out as `0x${string}`;
}

export function hexToUint8Array(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error("Invalid hex byte payload.");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Decodes a Soroban contract StrKey (`C...`) into a 32-byte `0x`-prefixed EVM `bytes32`.
 */
export function stellarContractToBytes32(contractId: string): `0x${string}` {
  const trimmed = contractId.trim();
  if (!StrKey.isValidContract(trimmed)) {
    throw new Error(`Invalid Stellar contract ID: ${contractId}`);
  }
  const decoded = StrKey.decodeContract(trimmed);
  if (decoded.length !== 32) {
    throw new Error("Decoded Stellar contract ID must be 32 bytes.");
  }
  return bytesToHex(decoded);
}

/**
 * Encodes Stellar `CctpForwarder` hookData:
 * - Bytes 0..23: 24 zero bytes (magic padding)
 * - Bytes 24..27: uint32 big-endian hook version (0)
 * - Bytes 28..31: uint32 big-endian length of forwardRecipient strkey
 * - Bytes 32..(32+L): UTF-8 bytes of forwardRecipient (`G...`, `M...`, or `C...`)
 */
export function encodeStellarForwarderHookData(
  forwardRecipient: string
): `0x${string}` {
  const trimmed = forwardRecipient.trim();
  if (
    !StrKey.isValidEd25519PublicKey(trimmed) &&
    !StrKey.isValidMed25519PublicKey(trimmed) &&
    !StrKey.isValidContract(trimmed)
  ) {
    throw new Error(
      `Invalid Stellar forwardRecipient StrKey: ${forwardRecipient}`
    );
  }

  const recipientBytes = new TextEncoder().encode(trimmed);
  const magic = new Uint8Array(24);
  const header = new Uint8Array(8);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0, false); // version = 0
  view.setUint32(4, recipientBytes.length, false); // strkey byte length

  return concatHex([
    bytesToHex(magic),
    bytesToHex(header),
    toHex(recipientBytes),
  ]);
}

/**
 * Converts 7-decimal Stellar USDC stroops to 6-decimal EVM micro-USDC.
 * Rejects amounts with a non-zero 7th decimal digit to preserve exact parity.
 */
export function stellarStroopsToMicroUsdc(stroops: bigint): bigint {
  if (stroops <= BigInt(0)) {
    throw new Error("Amount must be greater than zero.");
  }
  if (stroops % BigInt(10) !== BigInt(0)) {
    throw new Error(
      "Circle CCTP supports up to 6 decimal places on EVM. Remove the 7th decimal digit."
    );
  }
  return stroops / BigInt(10);
}

/**
 * Converts 6-decimal EVM micro-USDC to 7-decimal Stellar USDC stroops.
 */
export function microUsdcToStellarStroops(microUsdc: bigint): bigint {
  return microUsdc * BigInt(10);
}

/**
 * Computes exact Base Sepolia burn amount and `maxFee` for Standard (2000) or Fast (1000) CCTP V2 transfers.
 */
export function calculateCctpBurnAmounts(
  targetMicroUsdc: bigint,
  mode: CctpSpeedMode,
  feeTiers: CctpFeeTier[]
): CctpBurnAmounts {
  if (mode === "standard") {
    return {
      targetMicroUsdc,
      maxFeeMicroUsdc: BigInt(0),
      totalBurnMicroUsdc: targetMicroUsdc,
      minFinalityThreshold: 2000,
      feeBps: 0,
    };
  }

  const fastTier = feeTiers.find((t) => t.finalityThreshold <= 1000);
  const feeBps = fastTier ? fastTier.minimumFee : 1.3;

  let maxFeeMicroUsdc = BigInt(0);
  if (feeBps > 0) {
    // 10% safety buffer over Circle's minimumFee (expressed in bps, scaled by 100 -> / 1_000_000)
    const scaledWithBuffer = BigInt(Math.ceil(feeBps * 110));
    maxFeeMicroUsdc =
      (targetMicroUsdc * scaledWithBuffer + BigInt(999_999)) /
      BigInt(1_000_000);
    if (maxFeeMicroUsdc < BigInt(1)) {
      maxFeeMicroUsdc = BigInt(1);
    }
  }

  return {
    targetMicroUsdc,
    maxFeeMicroUsdc,
    totalBurnMicroUsdc: targetMicroUsdc + maxFeeMicroUsdc,
    minFinalityThreshold: 1000,
    feeBps,
  };
}

async function evmRpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(ORBITSPLIT_CONFIG.evmRpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Base Sepolia RPC error (${res.status}).`);
  }

  const json = (await res.json()) as {
    result?: T;
    error?: { message?: string };
  };
  if (json.error) {
    throw new Error(json.error.message ?? "Base Sepolia RPC call failed.");
  }
  if (json.result === undefined) {
    throw new Error("Base Sepolia RPC returned an empty result.");
  }
  return json.result;
}

/**
 * Queries live Circle Iris V2 burn fee tiers for Base Sepolia (6) -> Stellar (27).
 */
export async function fetchCctpFees(): Promise<CctpFeeTier[]> {
  const res = await fetch("/api/cctp/fees", { cache: "no-store" });
  if (!res.ok) {
    return [
      { finalityThreshold: 1000, minimumFee: 1.3 },
      { finalityThreshold: 2000, minimumFee: 0 },
    ];
  }
  const data = (await res.json()) as { fees?: CctpFeeTier[] };
  return Array.isArray(data.fees) && data.fees.length > 0
    ? data.fees
    : [
        { finalityThreshold: 1000, minimumFee: 1.3 },
        { finalityThreshold: 2000, minimumFee: 0 },
      ];
}

/**
 * Reads Base Sepolia USDC balance and TokenMessengerV2 allowance for an EVM address.
 */
export async function fetchBaseSepoliaUsdcState(
  owner: `0x${string}`
): Promise<EvmUsdcAccountState> {
  const balanceCallData = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [owner],
  });
  const allowanceCallData = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: "allowance",
    args: [
      owner,
      ORBITSPLIT_CONFIG.evmTokenMessengerV2Address as `0x${string}`,
    ],
  });

  const [balHex, allowHex] = await Promise.all([
    evmRpcCall<`0x${string}`>("eth_call", [
      { to: ORBITSPLIT_CONFIG.evmUsdcAddress, data: balanceCallData },
      "latest",
    ]),
    evmRpcCall<`0x${string}`>("eth_call", [
      { to: ORBITSPLIT_CONFIG.evmUsdcAddress, data: allowanceCallData },
      "latest",
    ]),
  ]);

  const balanceMicroUsdc = decodeFunctionResult({
    abi: ERC20_ABI,
    functionName: "balanceOf",
    data: balHex,
  });
  const allowanceMicroUsdc = decodeFunctionResult({
    abi: ERC20_ABI,
    functionName: "allowance",
    data: allowHex,
  });

  return { balanceMicroUsdc, allowanceMicroUsdc };
}

/**
 * Polls Base Sepolia RPC until an EVM transaction receipt is mined and confirms success.
 */
export async function waitForEvmReceipt(
  txHash: `0x${string}`,
  timeoutMs = 120_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const receipt = await evmRpcCall<{ status?: string } | null>(
      "eth_getTransactionReceipt",
      [txHash]
    );
    if (receipt) {
      if (receipt.status === "0x0") {
        throw new Error(`Base Sepolia transaction ${txHash} reverted.`);
      }
      return;
    }
    await sleep(2000);
  }

  throw new Error(
    `Timed out waiting for Base Sepolia transaction ${txHash} confirmation.`
  );
}

/**
 * Approves Base Sepolia `TokenMessengerV2` to spend `amountMicroUsdc` of USDC.
 */
export async function approveBaseSepoliaUsdc(
  owner: `0x${string}`,
  amountMicroUsdc: bigint
): Promise<{ txHash: `0x${string}` }> {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!ethereum) {
    throw new Error("MetaMask EVM provider is unavailable.");
  }

  const data = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: "approve",
    args: [
      ORBITSPLIT_CONFIG.evmTokenMessengerV2Address as `0x${string}`,
      amountMicroUsdc,
    ],
  });

  const txHash = (await ethereum.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: owner,
        to: ORBITSPLIT_CONFIG.evmUsdcAddress,
        data,
      },
    ],
  })) as `0x${string}`;

  await waitForEvmReceipt(txHash);
  return { txHash };
}

/**
 * Calls `TokenMessengerV2.depositForBurnWithHook` on Base Sepolia targeting Stellar Domain 27
 * and `CctpForwarder` with the creditor's Stellar `forwardRecipient` encoded in `hookData`.
 */
export async function burnUsdcForStellar(params: {
  owner: `0x${string}`;
  creditorStellarAddress: string;
  burnAmountMicroUsdc: bigint;
  maxFeeMicroUsdc: bigint;
  minFinalityThreshold: number;
}): Promise<{
  txHash: `0x${string}`;
  hookData: `0x${string}`;
  mintRecipientBytes32: `0x${string}`;
}> {
  const ethereum = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!ethereum) {
    throw new Error("MetaMask EVM provider is unavailable.");
  }

  const mintRecipientBytes32 = stellarContractToBytes32(
    ORBITSPLIT_CONFIG.stellarCctpForwarder
  );
  const hookData = encodeStellarForwarderHookData(params.creditorStellarAddress);

  const data = encodeFunctionData({
    abi: TOKEN_MESSENGER_V2_ABI,
    functionName: "depositForBurnWithHook",
    args: [
      params.burnAmountMicroUsdc,
      ORBITSPLIT_CONFIG.stellarCctpDomain,
      mintRecipientBytes32,
      ORBITSPLIT_CONFIG.evmUsdcAddress as `0x${string}`,
      mintRecipientBytes32,
      params.maxFeeMicroUsdc,
      params.minFinalityThreshold,
      hookData,
    ],
  });

  const txHash = (await ethereum.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: params.owner,
        to: ORBITSPLIT_CONFIG.evmTokenMessengerV2Address,
        data,
      },
    ],
  })) as `0x${string}`;

  await waitForEvmReceipt(txHash);
  return { txHash, hookData, mintRecipientBytes32 };
}

/**
 * Queries `/api/cctp/attestation` once for a Base Sepolia burn transaction hash.
 */
export async function fetchCctpAttestationOnce(
  burnTxHash: string
): Promise<CctpAttestationPayload> {
  const res = await fetch(
    `/api/cctp/attestation?txHash=${encodeURIComponent(burnTxHash)}`,
    { cache: "no-store" }
  );
  const data = (await res.json().catch(() => ({}))) as CctpAttestationPayload & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error ?? `Circle Iris attestation query failed (${res.status}).`
    );
  }
  return data;
}

/**
 * Polls Circle Iris V2 until the burn message and attestation signature are complete.
 */
export async function pollCctpAttestation(
  burnTxHash: string,
  options?: {
    onUpdate?: (status: string, attempt: number) => void;
    signal?: AbortSignal;
    maxAttempts?: number;
    intervalMs?: number;
  }
): Promise<{
  message: `0x${string}`;
  attestation: `0x${string}`;
  eventNonce?: string | null;
}> {
  const maxAttempts = options?.maxAttempts ?? 90;
  const intervalMs = options?.intervalMs ?? 4000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options?.signal?.aborted) {
      throw new Error("Attestation polling was cancelled.");
    }

    const payload = await fetchCctpAttestationOnce(burnTxHash);
    options?.onUpdate?.(payload.status, attempt);

    if (
      payload.status === "complete" &&
      payload.message &&
      payload.attestation &&
      payload.attestation !== "PENDING" &&
      isHex(payload.message) &&
      isHex(payload.attestation)
    ) {
      return {
        message: payload.message,
        attestation: payload.attestation,
        eventNonce: payload.eventNonce,
      };
    }

    await sleep(intervalMs);
  }

  throw new Error(
    "Timed out waiting for Circle Iris V2 attestation. You can resume using your Base Sepolia burn tx hash."
  );
}

/**
 * Relays the attested CCTP message to Stellar Testnet `CctpForwarder.mint_and_forward`,
 * which mints USDC and forwards it atomically to the creditor's Stellar account.
 */
export async function relayMintAndForwardOnStellar(
  params: {
    caller: string;
    messageHex: string;
    attestationHex: string;
  },
  signStellarTx: (xdr: string) => Promise<string>
): Promise<{ txHash: string }> {
  const server = new rpc.Server(ORBITSPLIT_CONFIG.stellarRpcUrl);
  const account = await server.getAccount(params.caller);
  const forwarder = new Contract(ORBITSPLIT_CONFIG.stellarCctpForwarder);

  const msgBytes = hexToUint8Array(params.messageHex);
  const attBytes = hexToUint8Array(params.attestationHex);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: ORBITSPLIT_CONFIG.stellarNetworkPassphrase,
  })
    .addOperation(
      forwarder.call(
        "mint_and_forward",
        xdr.ScVal.scvBytes(Buffer.from(msgBytes)),
        xdr.ScVal.scvBytes(Buffer.from(attBytes))
      )
    )
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    const errText =
      "error" in sim && sim.error
        ? String(sim.error)
        : "Simulation failed for CctpForwarder.mint_and_forward";
    if (
      errText.toLowerCase().includes("nonce") ||
      errText.toLowerCase().includes("already")
    ) {
      throw new Error(
        `CCTP message nonce was already relayed on Stellar (${errText}).`
      );
    }
    throw new Error(errText);
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  const signedXdr = await signStellarTx(assembled.toXDR());
  const signedTx = TransactionBuilder.fromXDR(
    signedXdr,
    ORBITSPLIT_CONFIG.stellarNetworkPassphrase
  );

  const sendResp = await server.sendTransaction(signedTx);
  if (sendResp.status === "ERROR") {
    throw new Error(`CctpForwarder transaction rejected (${sendResp.hash}).`);
  }

  for (let attempt = 0; attempt < 30; attempt++) {
    const txResp = await server.getTransaction(sendResp.hash);
    if (txResp.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { txHash: sendResp.hash };
    }
    if (txResp.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(
        `CctpForwarder transaction ${sendResp.hash} failed on-chain.`
      );
    }
    await sleep(1200);
  }

  throw new Error(
    `Timed out waiting for Stellar mint_and_forward (${sendResp.hash}).`
  );
}
