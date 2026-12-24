import assert from "node:assert/strict";
import test from "node:test";
import {
  ORBITSPLIT_CONFIG,
  formatTokenAmount,
  parseTokenAmount,
} from "./config";
import {
  calculateCctpBurnAmounts,
  encodeStellarForwarderHookData,
  microUsdcToStellarStroops,
  stellarContractToBytes32,
  stellarStroopsToMicroUsdc,
} from "./cctp-client";
import { applyMaxSlippage } from "./swap-router";

test("formatTokenAmount & parseTokenAmount handle 7 and 6 decimal precision", () => {
  assert.equal(formatTokenAmount(BigInt(10_000_000), 7), "1");
  assert.equal(formatTokenAmount(BigInt(3_050_000), 7), "0.305");
  assert.equal(formatTokenAmount(BigInt(-500_000), 6), "-0.5");

  assert.equal(parseTokenAmount("1.25", 7), BigInt(12_500_000));
  assert.equal(parseTokenAmount("0.300000", 6), BigInt(300_000));

  assert.throws(() => parseTokenAmount("0", 7), /greater than zero/);
  assert.throws(() => parseTokenAmount("-1", 7), /valid positive number/);
  assert.throws(() => parseTokenAmount("1.1234567", 6), /Maximum 6 decimal/);
});

test("applyMaxSlippage uses exact bigint ceiling math", () => {
  assert.equal(applyMaxSlippage(BigInt(10_000), 50), BigInt(10_050));
  assert.equal(applyMaxSlippage(BigInt(10_000), 25), BigInt(10_025));
  assert.equal(applyMaxSlippage(BigInt(10_000), 100), BigInt(10_100));
  assert.equal(applyMaxSlippage(BigInt(10_000), 200), BigInt(10_200));
  assert.equal(applyMaxSlippage(BigInt(1), 50), BigInt(2));
});

test("stellarContractToBytes32 decodes CctpForwarder to exact 32-byte hex", () => {
  const bytes32 = stellarContractToBytes32(
    ORBITSPLIT_CONFIG.stellarCctpForwarder
  );
  assert.equal(
    bytes32,
    "0x3de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e"
  );
  assert.equal(bytes32.length, 66);

  assert.throws(
    () =>
      stellarContractToBytes32(
        "GCFGKLCBV5IGJYGRR7FJNU53HFV5674PMQNNJT6HRAFGUAHZ7V3ZELXR"
      ),
    /Invalid Stellar contract ID/
  );
});

test("encodeStellarForwarderHookData builds 88-byte CctpForwarder frame", () => {
  const recipient =
    "GCFGKLCBV5IGJYGRR7FJNU53HFV5674PMQNNJT6HRAFGUAHZ7V3ZELXR";
  const hookData = encodeStellarForwarderHookData(recipient);

  // 24 zero bytes + 4-byte version + 4-byte length + 56-byte strkey = 88 bytes (178 chars with 0x)
  assert.equal(hookData.length, 2 + 88 * 2);
  assert.equal(hookData.slice(2, 50), "00".repeat(24));
  assert.equal(hookData.slice(50, 58), "00000000"); // version = 0
  assert.equal(hookData.slice(58, 66), "00000038"); // length = 56 (0x38)

  const decodedRecipient = Buffer.from(hookData.slice(66), "hex").toString(
    "utf8"
  );
  assert.equal(decodedRecipient, recipient);

  assert.throws(
    () => encodeStellarForwarderHookData("not-a-stellar-key"),
    /Invalid Stellar forwardRecipient/
  );
});

test("stellarStroopsToMicroUsdc & microUsdcToStellarStroops enforce exact 6<->7 decimal parity", () => {
  assert.equal(stellarStroopsToMicroUsdc(BigInt(3_000_000)), BigInt(300_000));
  assert.equal(microUsdcToStellarStroops(BigInt(300_000)), BigInt(3_000_000));

  assert.throws(
    () => stellarStroopsToMicroUsdc(BigInt(10_000_005)),
    /up to 6 decimal places/
  );
  assert.throws(
    () => stellarStroopsToMicroUsdc(BigInt(0)),
    /greater than zero/
  );
});

test("calculateCctpBurnAmounts handles standard and fast finality tiers", () => {
  const tiers = [
    { finalityThreshold: 1000, minimumFee: 1.3 },
    { finalityThreshold: 2000, minimumFee: 0 },
  ];

  const standard = calculateCctpBurnAmounts(
    BigInt(1_000_000),
    "standard",
    tiers
  );
  assert.equal(standard.minFinalityThreshold, 2000);
  assert.equal(standard.maxFeeMicroUsdc, BigInt(0));
  assert.equal(standard.totalBurnMicroUsdc, BigInt(1_000_000));

  const fast = calculateCctpBurnAmounts(BigInt(1_000_000), "fast", tiers);
  assert.equal(fast.minFinalityThreshold, 1000);
  assert.equal(fast.maxFeeMicroUsdc, BigInt(143));
  assert.equal(fast.totalBurnMicroUsdc, BigInt(1_000_143));
});
