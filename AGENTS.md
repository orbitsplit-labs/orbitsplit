# AGENTS.md

Repository guide for OrbitSplit.

## Repository Layout

- `contracts/settlement/` — Rust/Soroban smart contract for group creation, expense splitting, balance tracking, and settlement receipts.
- `config/networks.json` — Verified Stellar (Testnet/Mainnet) and EVM/Circle CCTP network metadata and contract addresses.
- `docs/ROADMAP.md` — 10-day progressive build plan.
- `web/` — Next.js frontend (planned for Days 6–9).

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
