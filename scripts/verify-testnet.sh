#!/usr/bin/env bash
set -euo pipefail

CONTRACT_ID="${1:-${STELLAR_CONTRACT_ID:-CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT}}"
NETWORK="${STELLAR_NETWORK:-testnet}"
DEPLOYER="${STELLAR_SOURCE_ACCOUNT:-deployer}"
ALICE="${STELLAR_ALICE_ACCOUNT:-alice}"

DEPLOYER_ADDR=$(stellar keys address "$DEPLOYER")
ALICE_ADDR=$(stellar keys address "$ALICE")
XLM_SAC=$(stellar contract id asset --asset native --network "$NETWORK")

echo "==> Contract: $CONTRACT_ID"
echo "==> Deployer: $DEPLOYER_ADDR"
echo "==> Alice:    $ALICE_ADDR"
echo "==> XLM SAC:  $XLM_SAC"

echo "==> 1. Creating group on Testnet..."
GROUP_ID=$(stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$DEPLOYER" \
  --network "$NETWORK" \
  --send=yes \
  -- create_group \
  --creator "$DEPLOYER_ADDR" \
  --name "OrbitSplit Testnet Demo" \
  --settlement_token "$XLM_SAC" \
  --initial_members "[\"$ALICE_ADDR\"]")
echo "Created Group ID: $GROUP_ID"

echo "==> 2. Recording equal expense (1 XLM = 10000000 stroops)..."
EXPENSE_ID=$(stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$DEPLOYER" \
  --network "$NETWORK" \
  --send=yes \
  -- record_expense \
  --payer "$DEPLOYER_ADDR" \
  --group_id "$GROUP_ID" \
  --total_amount 10000000 \
  --participants "[\"$DEPLOYER_ADDR\",\"$ALICE_ADDR\"]" \
  --description "Testnet Verification Dinner")
echo "Recorded Expense ID: $EXPENSE_ID"

echo "==> 3. Querying deterministic settlement plan..."
stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$DEPLOYER" \
  --network "$NETWORK" \
  -- get_settlement_plan \
  --group_id "$GROUP_ID"

echo "==> 4. Settling debt directly on Stellar (0.5 XLM = 5000000 stroops)..."
RECEIPT_ID=$(stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$ALICE" \
  --network "$NETWORK" \
  --send=yes \
  -- settle_direct \
  --debtor "$ALICE_ADDR" \
  --group_id "$GROUP_ID" \
  --creditor "$DEPLOYER_ADDR" \
  --amount 5000000)
echo "Settlement Receipt ID: $RECEIPT_ID"

echo "==> 5. Verifying settlement receipt and zeroed balances..."
stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$DEPLOYER" \
  --network "$NETWORK" \
  -- get_receipt \
  --group_id "$GROUP_ID" \
  --receipt_id "$RECEIPT_ID"

stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$DEPLOYER" \
  --network "$NETWORK" \
  -- get_group_balances \
  --group_id "$GROUP_ID"
