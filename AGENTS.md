# AGENTS.md

Repository guide for OrbitSplit.

## Repository Layout

- `contracts/settlement/` — Rust/Soroban smart contract for group creation, expense splitting, balance tracking, and settlement receipts.
- `config/networks.json` — Verified Stellar (Testnet/Mainnet) and EVM/Circle CCTP network metadata and contract addresses.
- `scripts/` — Stellar Testnet deployment (`deploy-testnet.sh`) and live verification scripts (`verify-testnet.sh`, `verify-swap-settlement.mjs`, `verify-cctp-settlement.mjs`).
- `docs/ROADMAP.md` — Feature phase roadmap.
- `web/` — Next.js frontend workspace.

## Toolchain

Verified local toolchain:
- `rustc 1.96.0` (`wasm32v1-none` target installed)
- `stellar 30.0.1`
- `node v24.13.0` / `npm 11.6.2`

## Commands

Run contract unit tests:
```bash
cd contracts && cargo test
```

Compile Soroban WASM artifact:
```bash
cd contracts && stellar contract build
```

Validate network config JSON:
```bash
node -e "JSON.parse(require('fs').readFileSync('config/networks.json','utf8'))"
```

Run web tests, typecheck, production build, and dev server:
```bash
cd web && npm test && npm run lint && npm run build
cd web && npm run dev
```

Run live Stellar Testnet verification scripts:
```bash
./scripts/verify-testnet.sh
node scripts/verify-swap-settlement.mjs
BASE_SEPOLIA_PRIVATE_KEY=0x... node scripts/verify-cctp-settlement.mjs
```
