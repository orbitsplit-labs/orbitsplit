# OrbitSplit

**Chain- & Stablecoin-Agnostic Group Settlement on Stellar**

**Live Demo:** [https://orbitsplit-teal.vercel.app/](https://orbitsplit-teal.vercel.app/)

OrbitSplit lets distributed teams, DAOs, and travel groups split shared expenses and settle balances in one clean target asset on Stellar—regardless of which chain or stablecoin each participant holds.

## Who It Is For

- **Distributed teams & DAOs** reimbursing shared expenses across contributors holding different stablecoins or sitting on different networks.
- **Crypto-native travel groups & friends** who want Splitwise-style debt netting with instant, verifiable on-chain settlement.

## Architecture

1. **Soroban Settlement Contract (`contracts/settlement`)**
   Manages groups, shared expenses, deterministic net-balance tracking, and settlement receipts.
2. **Multi-Asset Stellar Settlement (Soroswap Aggregator & Horizon SDEX)**
   Allows Stellar participants to settle in any supported asset (e.g., `XLM`, `EURC`, `USDC`), routing swaps through on-chain liquidity (Curve, Sushi, Soroswap, SDEX) so the creditor receives the group's chosen settlement asset.
3. **Cross-Chain Settlement via Circle CCTP V2 (Domain 27)**
   Allows EVM participants (starting with Base Sepolia) to settle directly from MetaMask via Circle CCTP (`depositForBurnWithHook` -> Iris V2 attestation -> Stellar `CctpForwarder.mint_and_forward` -> contract receipt).
4. **Wallets**
   Supports **Varial** (formerly Freighter) and **MetaMask** (both Stellar native and EVM).

## Feature Checklist

### Core Smart Contract
- [x] Soroban workspace, domain types (`Group`, `Expense`, `SettlementReceipt`), and network registry (`config/networks.json`)
- [x] Group creation, member management, and equal/custom expense splitting
- [x] Deterministic debt-netting queries and settlement execution (`StellarDirect`, `StellarSwap`, `CircleCctp`)
- [x] Testnet deployment & TypeScript client bindings

### Web Application & Settlement Rails
- [x] Next.js frontend with Varial + MetaMask (Stellar & EVM) wallet support
- [x] Group, expense, and net-debt simplification UI
- [x] Stellar multi-asset swap settlement via Soroswap Aggregator (Curve, Sushi, Soroswap, SDEX)
- [x] EVM -> Stellar cross-chain settlement via Circle CCTP (Base Sepolia -> Stellar Domain 27)
- [x] End-to-end Testnet verification & live transaction hashes

## How to Run

### Quick Start (One Command)

- **Live Hosted App:** [https://orbitsplit-teal.vercel.app/](https://orbitsplit-teal.vercel.app/)

No API keys or secrets are required to run the live Stellar Testnet demo locally:

```bash
cd web && npm install && npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

> **Optional:** Copy `.env.example` to `web/.env.local` and set `SOROSWAP_API_KEY` if you want to route through the Soroswap Aggregator API (`Curve`, `Sushi`, `Soroswap`, `SDEX`). When omitted, OrbitSplit automatically routes Stellar swaps live via permissionless Horizon SDEX path payments.

### Prerequisites

- Rust (`1.96.0+`) with `wasm32v1-none` target
- Stellar CLI (`30.0.1+`)
- Node.js (`24+`)

### Build & Test the Soroban Contract

```bash
cd contracts
cargo test
stellar contract build
```

### Web App Tests & Production Build

```bash
cd web
npm test
npm run lint
npm run build
```

### Testnet Deployment & Live Verification

- **Settlement Contract ID (Testnet):** [`CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT`](https://stellar.expert/explorer/testnet/contract/CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT)
- **Deploy Transaction:** [`ad0a676561d90a3e3dd9de1fadddbcc543e691b8477edb908251ef13a80e1e81`](https://stellar.expert/explorer/testnet/tx/ad0a676561d90a3e3dd9de1fadddbcc543e691b8477edb908251ef13a80e1e81)

#### Direct Settlement Verification (XLM Group #1)
- `create_group`: [`1728c74411671d9453a95e8cba3fca4986382c0fa4f6f7b2df44a92ce5971831`](https://stellar.expert/explorer/testnet/tx/1728c74411671d9453a95e8cba3fca4986382c0fa4f6f7b2df44a92ce5971831)
- `record_expense`: [`1f0679f4b1211c1c02f1232c413759e8b46e69beaf51120fa519bfc423faf801`](https://stellar.expert/explorer/testnet/tx/1f0679f4b1211c1c02f1232c413759e8b46e69beaf51120fa519bfc423faf801)
- `settle_direct`: [`e31192edef81cb0cc2c32f22f2547264e15149ef57e57bdd07b1c543d0f7840f`](https://stellar.expert/explorer/testnet/tx/e31192edef81cb0cc2c32f22f2547264e15149ef57e57bdd07b1c543d0f7840f)

#### Live Multi-Asset Swap Verification (USDC Group #2)
- `create_group` (Circle USDC): [`252ce771309e2efa994ce49a9c128cba1379b327be465230e1e6ff2cb3ec6162`](https://stellar.expert/explorer/testnet/tx/252ce771309e2efa994ce49a9c128cba1379b327be465230e1e6ff2cb3ec6162)
- `record_custom_expense` (1.00 USDC): [`b2e06252eeae72211c292a705bbd414bf58f585496b086202b0bc6c7328fb182`](https://stellar.expert/explorer/testnet/tx/b2e06252eeae72211c292a705bbd414bf58f585496b086202b0bc6c7328fb182)
- `pathPaymentStrictReceive` (XLM &rarr; 0.30 USDC): [`08ac44f39d13a9a3c5ed722ae4d358798c186e26f800ad8d3fda012be4585a45`](https://stellar.expert/explorer/testnet/tx/08ac44f39d13a9a3c5ed722ae4d358798c186e26f800ad8d3fda012be4585a45)
- `record_settlement_receipt` (`StellarSwap`): [`5ab978a608fc04bc09b4d3e00c6f85e4cafb3096c16d7b2fc8455e375d299b45`](https://stellar.expert/explorer/testnet/tx/5ab978a608fc04bc09b4d3e00c6f85e4cafb3096c16d7b2fc8455e375d299b45)

```bash
# Redeploy and regenerate TypeScript bindings into web/src/contracts/settlement
./scripts/deploy-testnet.sh

# Run live Testnet direct settlement verification
./scripts/verify-testnet.sh

# Run live Testnet multi-asset XLM -> USDC swap settlement verification
node scripts/verify-swap-settlement.mjs

# Run live Base Sepolia -> Stellar Domain 27 Circle CCTP verification (requires Base Sepolia USDC + gas)
BASE_SEPOLIA_PRIVATE_KEY=0x... node scripts/verify-cctp-settlement.mjs
```

### Circle CCTP Contracts (Testnet)

- **Base Sepolia `TokenMessengerV2` (Domain `6`):** `0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA`
- **Base Sepolia `USDC`:** `0x036CbD53842c5426634e7929541eC2318f3dCF7e`
- **Stellar Testnet `CctpForwarder` (Domain `27`):** `CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ`
