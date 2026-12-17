#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTRACTS_DIR="$ROOT_DIR/contracts"
WASM_PATH="$CONTRACTS_DIR/target/wasm32v1-none/release/settlement.wasm"
BINDINGS_DIR="$ROOT_DIR/web/src/contracts/settlement"
SOURCE_ACCOUNT="${STELLAR_SOURCE_ACCOUNT:-deployer}"
NETWORK="${STELLAR_NETWORK:-testnet}"

echo "==> Building OrbitSplit settlement contract..."
(cd "$CONTRACTS_DIR" && stellar contract build)

echo "==> Deploying settlement.wasm to Stellar $NETWORK using account '$SOURCE_ACCOUNT'..."
CONTRACT_ID=$(stellar contract deploy \
  --wasm "$WASM_PATH" \
  --source-account "$SOURCE_ACCOUNT" \
  --network "$NETWORK")

echo "Deployed Contract ID: $CONTRACT_ID"

echo "==> Verifying contract version()..."
VERSION=$(stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source-account "$SOURCE_ACCOUNT" \
  --network "$NETWORK" \
  -- version)
echo "Contract version: $VERSION"

echo "==> Generating TypeScript client bindings into $BINDINGS_DIR..."
mkdir -p "$(dirname "$BINDINGS_DIR")"
stellar contract bindings typescript \
  --network "$NETWORK" \
  --contract-id "$CONTRACT_ID" \
  --output-dir "$BINDINGS_DIR" \
  --overwrite

echo "==> Done! Contract ID: $CONTRACT_ID"
