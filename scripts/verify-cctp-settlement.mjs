#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(
  path.resolve(__dirname, "../web/package.json")
);

const {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} = require("@stellar/stellar-sdk");

const {
  concatHex,
  createPublicClient,
  createWalletClient,
  http,
  isHex,
  parseAbi,
  toHex,
} = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { baseSepolia } = require("viem/chains");

const CONTRACT_ID =
  process.env.STELLAR_CONTRACT_ID ??
  "CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT";
const GROUP_ID = BigInt(process.env.STELLAR_GROUP_ID ?? "2");
const DEBTOR_ALIAS = process.env.STELLAR_DEBTOR_ALIAS ?? "bob";
const CREDITOR_ALIAS = process.env.STELLAR_CREDITOR_ALIAS ?? "deployer";
const CCTP_SPEED = process.env.CCTP_SPEED === "standard" ? "standard" : "fast";

const STELLAR_RPC_URL =
  process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const STELLAR_PASSPHRASE = "Test SDF Network ; September 2015";
const STELLAR_DOMAIN = 27;
const STELLAR_CCTP_FORWARDER =
  "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";

const BASE_SEPOLIA_RPC_URL =
  process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org";
const BASE_SEPOLIA_DOMAIN = 6;
const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const BASE_SEPOLIA_TOKEN_MESSENGER_V2 =
  "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";
const IRIS_API_URL =
  process.env.CIRCLE_IRIS_API_URL ?? "https://iris-api-sandbox.circle.com";

const ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
]);

const TOKEN_MESSENGER_V2_ABI = parseAbi([
  "function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadStellarKeypair(alias) {
  const secret = execFileSync("stellar", ["keys", "show", alias], {
    encoding: "utf8",
  }).trim();
  return Keypair.fromSecret(secret);
}

function stellarContractToBytes32(contractId) {
  assert.ok(StrKey.isValidContract(contractId), `Invalid contract: ${contractId}`);
  const decoded = StrKey.decodeContract(contractId);
  return `0x${Buffer.from(decoded).toString("hex")}`;
}

function encodeStellarForwarderHookData(recipient) {
  const recipientBytes = new TextEncoder().encode(recipient);
  const magic = new Uint8Array(24);
  const header = new Uint8Array(8);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0, false);
  view.setUint32(4, recipientBytes.length, false);
  return concatHex([
    `0x${Buffer.from(magic).toString("hex")}`,
    `0x${Buffer.from(header).toString("hex")}`,
    toHex(recipientBytes),
  ]);
}

async function simulateRead(server, contract, callerAddr, method, args) {
  const account = new Account(callerAddr, "0");
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: STELLAR_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error(`Read simulation failed for ${method}`);
  }
  return scValToNative(sim.result.retval);
}

async function sendSorobanTx(server, signer, op) {
  const account = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: STELLAR_PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    throw new Error(
      `Simulation failed: ${"error" in sim ? sim.error : "unknown"}`
    );
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  assembled.sign(signer);

  const sendResp = await server.sendTransaction(assembled);
  if (sendResp.status === "ERROR") {
    throw new Error(`sendTransaction rejected: ${sendResp.hash}`);
  }

  for (let i = 0; i < 30; i++) {
    const res = await server.getTransaction(sendResp.hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        txHash: sendResp.hash,
        value: res.returnValue ? scValToNative(res.returnValue) : undefined,
      };
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${sendResp.hash} failed on-chain.`);
    }
    await sleep(1200);
  }
  throw new Error(`Timed out waiting for ${sendResp.hash}`);
}

async function main() {
  const rawEvmKey = process.env.BASE_SEPOLIA_PRIVATE_KEY?.trim();
  if (!rawEvmKey || !/^0x[0-9a-fA-F]{64}$/.test(rawEvmKey)) {
    console.error(
      "Missing or invalid BASE_SEPOLIA_PRIVATE_KEY (expected 0x-prefixed 64-hex private key)."
    );
    console.error(
      "Example: BASE_SEPOLIA_PRIVATE_KEY=0x... node scripts/verify-cctp-settlement.mjs"
    );
    process.exit(1);
  }

  const evmAccount = privateKeyToAccount(rawEvmKey);
  const debtor = loadStellarKeypair(DEBTOR_ALIAS);
  const creditor = loadStellarKeypair(CREDITOR_ALIAS);

  const stellarServer = new rpc.Server(STELLAR_RPC_URL);
  const settlementContract = new Contract(CONTRACT_ID);
  const forwarderContract = new Contract(STELLAR_CCTP_FORWARDER);

  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(BASE_SEPOLIA_RPC_URL),
  });
  const walletClient = createWalletClient({
    account: evmAccount,
    chain: baseSepolia,
    transport: http(BASE_SEPOLIA_RPC_URL),
  });

  console.log("==> OrbitSplit Contract:", CONTRACT_ID);
  console.log("==> Group ID:           ", GROUP_ID.toString());
  console.log("==> EVM Burner:         ", evmAccount.address);
  console.log("==> Stellar Debtor:     ", debtor.publicKey());
  console.log("==> Stellar Creditor:   ", creditor.publicKey());

  // 1. Verify outstanding debt on-chain
  const plan = await simulateRead(
    stellarServer,
    settlementContract,
    creditor.publicKey(),
    "get_settlement_plan",
    [nativeToScVal(GROUP_ID, { type: "u64" })]
  );
  const debt = plan.find(
    (t) =>
      t.debtor === debtor.publicKey() && t.creditor === creditor.publicKey()
  );
  assert.ok(
    debt,
    `No outstanding debt found for ${DEBTOR_ALIAS} -> ${CREDITOR_ALIAS} in group ${GROUP_ID}`
  );

  const targetStroops = BigInt(debt.amount);
  assert.equal(
    targetStroops % 10n,
    0n,
    "Debt amount must be divisible by 10 for 6-decimal CCTP parity"
  );
  const targetMicroUsdc = targetStroops / 10n;

  // 2. Fetch live Circle Iris V2 fee tiers and compute burn + maxFee
  const feesRes = await fetch(
    `${IRIS_API_URL}/v2/burn/USDC/fees/${BASE_SEPOLIA_DOMAIN}/${STELLAR_DOMAIN}`
  );
  const feeTiers = feesRes.ok ? await feesRes.json() : [];
  let maxFeeMicroUsdc = 0n;
  let minFinalityThreshold = 2000;
  if (CCTP_SPEED === "fast") {
    minFinalityThreshold = 1000;
    const fastTier = feeTiers.find((t) => t.finalityThreshold <= 1000);
    const feeBps = fastTier ? Number(fastTier.minimumFee) : 1.3;
    if (feeBps > 0) {
      const scaled = BigInt(Math.ceil(feeBps * 110));
      maxFeeMicroUsdc =
        (targetMicroUsdc * scaled + 999_999n) / 1_000_000n || 1n;
    }
  }
  const totalBurnMicroUsdc = targetMicroUsdc + maxFeeMicroUsdc;

  const usdcBalance = await publicClient.readContract({
    address: BASE_SEPOLIA_USDC,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [evmAccount.address],
  });
  assert.ok(
    usdcBalance >= totalBurnMicroUsdc,
    `Insufficient Base Sepolia USDC: have ${usdcBalance}, need ${totalBurnMicroUsdc}`
  );

  const allowance = await publicClient.readContract({
    address: BASE_SEPOLIA_USDC,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: [evmAccount.address, BASE_SEPOLIA_TOKEN_MESSENGER_V2],
  });
  if (allowance < totalBurnMicroUsdc) {
    console.log("==> 1. Approving Base Sepolia TokenMessengerV2...");
    const approveHash = await walletClient.writeContract({
      address: BASE_SEPOLIA_USDC,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [BASE_SEPOLIA_TOKEN_MESSENGER_V2, totalBurnMicroUsdc],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
    console.log("    Approve Tx:", approveHash);
  } else {
    console.log("==> 1. Base Sepolia USDC allowance already sufficient.");
  }

  // 3. Burn USDC on Base Sepolia targeting Stellar CctpForwarder
  console.log(
    `==> 2. Burning ${totalBurnMicroUsdc} micro-USDC on Base Sepolia (${CCTP_SPEED})...`
  );
  const forwarderBytes32 = stellarContractToBytes32(STELLAR_CCTP_FORWARDER);
  const hookData = encodeStellarForwarderHookData(creditor.publicKey());

  const burnTxHash = await walletClient.writeContract({
    address: BASE_SEPOLIA_TOKEN_MESSENGER_V2,
    abi: TOKEN_MESSENGER_V2_ABI,
    functionName: "depositForBurnWithHook",
    args: [
      totalBurnMicroUsdc,
      STELLAR_DOMAIN,
      forwarderBytes32,
      BASE_SEPOLIA_USDC,
      forwarderBytes32,
      maxFeeMicroUsdc,
      minFinalityThreshold,
      hookData,
    ],
  });
  await publicClient.waitForTransactionReceipt({ hash: burnTxHash });
  console.log("    Base Sepolia Burn Tx:", burnTxHash);

  // 4. Poll Circle Iris V2 Attestation
  console.log("==> 3. Polling Circle Iris V2 attestation...");
  let msg = null;
  for (let attempt = 1; attempt <= 90; attempt++) {
    const res = await fetch(
      `${IRIS_API_URL}/v2/messages/${BASE_SEPOLIA_DOMAIN}?transactionHash=${burnTxHash}`
    );
    if (res.ok) {
      const json = await res.json();
      const first = json.messages?.[0];
      if (
        first &&
        first.status === "complete" &&
        isHex(first.message) &&
        isHex(first.attestation)
      ) {
        msg = first;
        break;
      }
    }
    await sleep(4000);
  }
  assert.ok(msg, "Timed out waiting for Circle Iris V2 attestation");
  console.log("    Attestation received! Nonce:", msg.eventNonce ?? "n/a");

  // 5. Relay CctpForwarder.mint_and_forward on Stellar Testnet
  console.log("==> 4. Relaying CctpForwarder.mint_and_forward on Stellar...");
  const mintRes = await sendSorobanTx(
    stellarServer,
    debtor,
    forwarderContract.call(
      "mint_and_forward",
      xdr.ScVal.scvBytes(Buffer.from(msg.message.slice(2), "hex")),
      xdr.ScVal.scvBytes(Buffer.from(msg.attestation.slice(2), "hex"))
    )
  );
  console.log("    Stellar Mint & Forward Tx:", mintRes.txHash);

  // 6. Record CircleCctp receipt on OrbitSplit contract
  console.log("==> 5. Recording CircleCctp receipt on OrbitSplit...");
  const receiptRes = await sendSorobanTx(
    stellarServer,
    debtor,
    settlementContract.call(
      "record_settlement_receipt",
      new Address(debtor.publicKey()).toScVal(),
      nativeToScVal(GROUP_ID, { type: "u64" }),
      new Address(debtor.publicKey()).toScVal(),
      new Address(creditor.publicKey()).toScVal(),
      nativeToScVal(targetStroops, { type: "i128" }),
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CircleCctp")]),
      nativeToScVal(burnTxHash, { type: "string" })
    )
  );

  const used = await simulateRead(
    stellarServer,
    settlementContract,
    creditor.publicKey(),
    "is_external_ref_used",
    [nativeToScVal(burnTxHash, { type: "string" })]
  );
  assert.equal(used, true, "burnTxHash must be marked used on-chain");

  console.log("\n=== LIVE CCTP VERIFICATION PASSED ===");
  console.log("Base Sepolia Burn Tx:     ", burnTxHash);
  console.log("Stellar CctpForwarder Tx: ", mintRes.txHash);
  console.log("OrbitSplit Receipt Tx:    ", receiptRes.txHash);
  console.log("Receipt ID:               ", String(receiptRes.value));
}

main().catch((err) => {
  console.error("CCTP verification failed:", err);
  process.exit(1);
});
