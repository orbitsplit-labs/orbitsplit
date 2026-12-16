# OrbitSplit

**Chain- & Stablecoin-Agnostic Group Settlement on Stellar**

OrbitSplit lets distributed teams, DAOs, and travel groups split shared expenses and settle balances in one clean target asset on Stellar—regardless of which chain or stablecoin each participant holds.

## Who It Is For

- **Distributed teams & DAOs** reimbursing shared expenses across contributors holding different stablecoins or sitting on different networks.
- **Crypto-native travel groups & friends** who want Splitwise-style debt netting with instant, verifiable on-chain settlement.

## Architecture

1. **Soroban Settlement Contract (`contracts/settlement`)**
   Manages groups, shared expenses, deterministic net-balance tracking, and settlement receipts.
2. **Multi-Asset Stellar Settlement (Soroswap Aggregator)**
   Allows Stellar participants to settle in any supported asset (e.g., `XLM`, `EURC`, `USDC`), routing swaps through on-chain liquidity (Curve, Sushi, Soroswap, SDEX) so the creditor receives the group's chosen settlement asset.
3. **Cross-Chain Settlement via Circle CCTP (Domain 27)**
   Allows EVM participants (starting with Base Sepolia) to settle directly from MetaMask via Circle CCTP (`depositForBurn` -> Iris attestation -> Stellar `CctpForwarder` / `MessageTransmitter` mint -> contract receipt).
4. **Wallets**
   Supports **Varial** (formerly Freighter) and **MetaMask** (both Stellar native and EVM).

## Current Status (Day 1 of 10)

- [x] Repository structure, environment template, and 10-day roadmap
- [x] Soroban `settlement` contract workspace and core domain types (`Group`, `Expense`, `SettlementReceipt`, `ContractError`)
- [x] Stellar & Circle CCTP network registry (`config/networks.json`)
- [ ] Group & expense recording, balance netting, and settlement instructions (Days 2–4)
- [ ] Testnet deployment & TypeScript bindings (Day 5)
- [ ] Next.js frontend, wallet integration, Soroswap routing, and Circle CCTP flow (Days 6–9)
- [ ] End-to-end testnet verification & submission polish (Day 10)

## How to Run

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
