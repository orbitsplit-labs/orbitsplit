# OrbitSplit 10-Day Build Roadmap

This project is built progressively over 10 days with clean, logical milestones.

- **Day 1:** Repository setup, documentation, Soroban workspace & core domain types, network/CCTP registry.
- **Day 2:** Group creation, member management, and equal/custom expense recording with balance updates.
- **Day 3:** Deterministic debt-netting queries and direct Stellar token settlement (`SettlementSource::StellarDirect`).
- **Day 4:** Swap-settled and cross-chain receipt recording (`StellarSwap`, `CircleCctp`), replay protection (`UsedExternalRef`), and edge-case tests.
- **Day 5:** Stellar Testnet deployment script, contract initialization, live verification transactions, and TypeScript bindings generation.
- **Day 6:** Next.js frontend scaffold, layout, and Varial + MetaMask (Stellar & EVM) wallet connection.
- **Day 7:** Group creation, expense logging, and net-debt simplification UI wired to the deployed Testnet contract.
- **Day 8:** Stellar multi-asset settlement flow via Soroswap Aggregator (Curve/Sushi/Soroswap/SDEX) with slippage controls.
- **Day 9:** Cross-chain EVM -> Stellar settlement flow via Circle CCTP (Base Sepolia -> Stellar Domain 27) with Iris attestation polling.
- **Day 10:** End-to-end Testnet dry run, live tx hashes in `README.md`, and final code/documentation polish.
