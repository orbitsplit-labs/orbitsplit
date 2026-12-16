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

## Feature Checklist

### Core Smart Contract
- [x] Soroban workspace, domain types (`Group`, `Expense`, `SettlementReceipt`), and network registry (`config/networks.json`)
- [ ] Group creation, member management, and equal/custom expense splitting
- [ ] Deterministic debt-netting queries and settlement execution (`StellarDirect`, `StellarSwap`, `CircleCctp`)
- [ ] Testnet deployment & TypeScript client bindings

### Web Application & Settlement Rails
- [ ] Next.js frontend with Varial + MetaMask (Stellar & EVM) wallet support
- [ ] Group, expense, and net-debt simplification UI
- [ ] Stellar multi-asset swap settlement via Soroswap Aggregator (Curve, Sushi, Soroswap, SDEX)
- [ ] EVM -> Stellar cross-chain settlement via Circle CCTP (Base Sepolia -> Stellar Domain 27)
- [ ] End-to-end Testnet verification & live transaction hashes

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
