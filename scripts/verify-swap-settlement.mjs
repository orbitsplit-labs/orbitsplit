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
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Memo,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} = require("@stellar/stellar-sdk");

const CONTRACT_ID =
  process.env.STELLAR_CONTRACT_ID ??
  "CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT";
const RPC_URL =
  process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const HORIZON_URL =
  process.env.STELLAR_HORIZON_URL ?? "https://horizon-testnet.stellar.org";
const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";

const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const USDC_SAC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const USDC_ASSET = new Asset("USDC", USDC_ISSUER);

const DEPLOYER_ALIAS = process.env.STELLAR_SOURCE_ACCOUNT ?? "deployer";
const ALICE_ALIAS = process.env.STELLAR_ALICE_ACCOUNT ?? "alice";
const BOB_ALIAS = process.env.STELLAR_BOB_ACCOUNT ?? "bob";

function loadKeypair(alias) {
  const secret = execFileSync("stellar", ["keys", "show", alias], {
    encoding: "utf8",
  }).trim();
  return Keypair.fromSecret(secret);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decimalToStroops(value, decimals = 7) {
  const [whole, frac = ""] = value.trim().split(".");
  return (
    BigInt(whole) * BigInt(10) ** BigInt(decimals) +
    BigInt(frac.slice(0, decimals).padEnd(decimals, "0"))
  );
}

function formatStroops(stroops, decimals = 7) {
  const div = BigInt(10) ** BigInt(decimals);
  const whole = stroops / div;
  const frac = (stroops % div).toString().padStart(decimals, "0");
  return `${whole}.${frac}`;
}

async function invokeContract(server, contract, signer, method, args) {
  const account = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    throw new Error(
      `Simulation failed for ${method}: ${"error" in sim ? sim.error : "unknown"}`
    );
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  assembled.sign(signer);

  const sendResp = await server.sendTransaction(assembled);
  if (sendResp.status === "ERROR") {
    throw new Error(`sendTransaction rejected for ${method}: ${sendResp.hash}`);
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

async function simulateRead(server, contract, callerAddr, method, args) {
  const account = new Account(callerAddr, "0");
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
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

async function main() {
  const deployer = loadKeypair(DEPLOYER_ALIAS);
  const alice = loadKeypair(ALICE_ALIAS);
  const bob = loadKeypair(BOB_ALIAS);

  const server = new rpc.Server(RPC_URL);
  const horizon = new Horizon.Server(HORIZON_URL);
  const contract = new Contract(CONTRACT_ID);

  console.log("==> Contract:", CONTRACT_ID);
  console.log("==> Deployer:", deployer.publicKey());
  console.log("==> Alice:   ", alice.publicKey());
  console.log("==> Bob:     ", bob.publicKey());

  // 1. Ensure deployer has a Circle Testnet USDC trustline to receive SDEX swap output
  const deployerAccount = await horizon.loadAccount(deployer.publicKey());
  const hasUsdcTrustline = deployerAccount.balances.some(
    (b) =>
      "asset_code" in b &&
      b.asset_code === "USDC" &&
      b.asset_issuer === USDC_ISSUER
  );
  if (!hasUsdcTrustline) {
    console.log("==> 1. Creating Circle Testnet USDC trustline for deployer...");
    const trustTx = new TransactionBuilder(deployerAccount, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(Operation.changeTrust({ asset: USDC_ASSET }))
      .setTimeout(60)
      .build();
    trustTx.sign(deployer);
    const trustRes = await horizon.submitTransaction(trustTx);
    console.log("    Trustline Tx:", trustRes.hash);
  } else {
    console.log("==> 1. Deployer already holds Circle Testnet USDC trustline.");
  }

  // 2. Create USDC group on Soroban contract
  console.log("==> 2. Creating USDC group on Testnet...");
  const groupRes = await invokeContract(
    server,
    contract,
    deployer,
    "create_group",
    [
      new Address(deployer.publicKey()).toScVal(),
      nativeToScVal("OrbitSplit USDC Multi-Rail Demo", { type: "string" }),
      new Address(USDC_SAC).toScVal(),
      xdr.ScVal.scvVec([
        new Address(alice.publicKey()).toScVal(),
        new Address(bob.publicKey()).toScVal(),
      ]),
    ]
  );
  const groupId = BigInt(groupRes.value);
  console.log(`    Group ID: ${groupId} | Tx: ${groupRes.txHash}`);

  // 3. Record 1.00 USDC custom expense (40% deployer, 30% alice, 30% bob)
  console.log("==> 3. Recording 1.00 USDC custom expense...");
  const expRes = await invokeContract(
    server,
    contract,
    deployer,
    "record_custom_expense",
    [
      new Address(deployer.publicKey()).toScVal(),
      nativeToScVal(groupId, { type: "u64" }),
      nativeToScVal(BigInt(10_000_000), { type: "i128" }),
      xdr.ScVal.scvVec([
        new Address(deployer.publicKey()).toScVal(),
        new Address(alice.publicKey()).toScVal(),
        new Address(bob.publicKey()).toScVal(),
      ]),
      xdr.ScVal.scvVec([
        nativeToScVal(BigInt(4_000_000), { type: "i128" }),
        nativeToScVal(BigInt(3_000_000), { type: "i128" }),
        nativeToScVal(BigInt(3_000_000), { type: "i128" }),
      ]),
      nativeToScVal("Conference Hotel & Dinner", { type: "string" }),
    ]
  );
  console.log(`    Expense ID: ${expRes.value} | Tx: ${expRes.txHash}`);

  // 4. Query live Horizon SDEX strict-receive path for XLM -> 0.3000000 USDC and execute swap
  console.log("==> 4. Querying live Horizon SDEX path (XLM -> 0.30 USDC)...");
  const destAmountStroops = BigInt(3_000_000);
  const destAmountStr = formatStroops(destAmountStroops, 7);
  const pathUrl = `${HORIZON_URL}/paths/strict-receive?destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=${USDC_ISSUER}&destination_amount=${destAmountStr}&source_assets=native`;
  const pathResp = await fetch(pathUrl);
  if (!pathResp.ok) {
    throw new Error(`Horizon path query failed (${pathResp.status})`);
  }
  const pathJson = await pathResp.json();
  const records = pathJson._embedded?.records ?? [];
  assert.ok(records.length > 0, "Expected at least one live XLM -> USDC path");

  let best = records[0];
  let bestIn = decimalToStroops(best.source_amount, 7);
  for (const r of records.slice(1)) {
    const candidate = decimalToStroops(r.source_amount, 7);
    if (candidate > 0n && candidate < bestIn) {
      best = r;
      bestIn = candidate;
    }
  }
  const maxIn = (bestIn * 10_050n + 9_999n) / 10_000n; // 50 bps slippage
  const hops = best.path.map((h) =>
    h.asset_type === "native"
      ? Asset.native()
      : new Asset(h.asset_code, h.asset_issuer)
  );

  const aliceAccount = await horizon.loadAccount(alice.publicKey());
  const swapTx = new TransactionBuilder(aliceAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: formatStroops(maxIn, 7),
        destination: deployer.publicKey(),
        destAsset: USDC_ASSET,
        destAmount: destAmountStr,
        path: hops,
      })
    )
    .addMemo(Memo.text("OrbitSplit Swap"))
    .setTimeout(60)
    .build();
  swapTx.sign(alice);
  const swapResp = await horizon.submitTransaction(swapTx);
  const swapTxHash = swapResp.hash;
  console.log(
    `    Swapped ~${formatStroops(bestIn, 7)} XLM -> 0.30 USDC | Tx: ${swapTxHash}`
  );

  // 5. Record StellarSwap receipt on Soroban contract
  console.log("==> 5. Recording StellarSwap receipt on Soroban...");
  const receiptRes = await invokeContract(
    server,
    contract,
    alice,
    "record_settlement_receipt",
    [
      new Address(alice.publicKey()).toScVal(),
      nativeToScVal(groupId, { type: "u64" }),
      new Address(alice.publicKey()).toScVal(),
      new Address(deployer.publicKey()).toScVal(),
      nativeToScVal(destAmountStroops, { type: "i128" }),
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("StellarSwap")]),
      nativeToScVal(swapTxHash, { type: "string" }),
    ]
  );
  console.log(
    `    Receipt ID: ${receiptRes.value} | Tx: ${receiptRes.txHash}`
  );

  // 6. Verify replay protection, Alice's zeroed balance, and remaining plan
  console.log("==> 6. Verifying replay protection & updated group state...");
  const used = await simulateRead(
    server,
    contract,
    deployer.publicKey(),
    "is_external_ref_used",
    [nativeToScVal(swapTxHash, { type: "string" })]
  );
  assert.equal(used, true, "external_ref must be marked used");

  const aliceBal = await simulateRead(
    server,
    contract,
    deployer.publicKey(),
    "get_balance",
    [
      nativeToScVal(groupId, { type: "u64" }),
      new Address(alice.publicKey()).toScVal(),
    ]
  );
  assert.equal(BigInt(aliceBal), 0n, "Alice balance must be zeroed");

  const plan = await simulateRead(
    server,
    contract,
    deployer.publicKey(),
    "get_settlement_plan",
    [nativeToScVal(groupId, { type: "u64" })]
  );
  assert.equal(plan.length, 1, "Only Bob -> Deployer debt should remain");
  assert.equal(plan[0].debtor, bob.publicKey());
  assert.equal(plan[0].creditor, deployer.publicKey());
  assert.equal(BigInt(plan[0].amount), 3_000_000n);

  console.log("\n=== LIVE TESTNET VERIFICATION PASSED ===");
  console.log("Group ID:               ", groupId.toString());
  console.log("create_group Tx:        ", groupRes.txHash);
  console.log("record_custom_expense Tx:", expRes.txHash);
  console.log("SDEX XLM->USDC Swap Tx: ", swapTxHash);
  console.log("StellarSwap Receipt Tx: ", receiptRes.txHash);
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
