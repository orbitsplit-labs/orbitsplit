# OrbitSplit Roadmap

OrbitSplit is organized into five progressive feature phases.

## Phase 1: Core Soroban Settlement Contract
- Repository structure, environment template, and Stellar/Circle CCTP network registry (`config/networks.json`)
- Soroban workspace and core domain types (`Group`, `Expense`, `SettlementReceipt`, `ContractError`)
- Group creation, member management, and equal/custom expense splitting with net-balance accounting
- Deterministic debt-netting queries, direct Stellar settlement (`StellarDirect`), swap/CCTP receipt recording (`StellarSwap`, `CircleCctp`), and replay protection

## Phase 2: Testnet Deployment & Typed Client Bindings
- Stellar Testnet deployment script and contract initialization
- Live Testnet verification transactions
- Generated TypeScript contract bindings for the web app

## Phase 3: Web App & Wallet Integration
- Next.js frontend scaffold and core navigation
- Varial (formerly Freighter) and MetaMask (Stellar native + EVM) wallet connections
- Group creation, expense logging, and net-debt simplification UI wired to the Testnet contract

## Phase 4: Multi-Asset Swaps & Cross-Chain Settlement
- Stellar multi-asset settlement via Soroswap Aggregator (Curve, Sushi, Soroswap, SDEX) with slippage bounds
- Cross-chain EVM -> Stellar settlement via Circle CCTP (Base Sepolia -> Stellar Domain 27) with Iris attestation polling

## Phase 5: End-to-End Verification & Polish
- Full Testnet dry run across all settlement rails
- Verified contract IDs and live transaction hashes documented in `README.md`
- Final code quality and documentation review
