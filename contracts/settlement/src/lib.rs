#![no_std]

mod errors;
mod types;

pub use errors::ContractError;
pub use types::{DataKey, Expense, Group, SettlementReceipt, SettlementSource};

use soroban_sdk::{contract, contractimpl};

/// Core settlement contract for OrbitSplit group expenses.
#[contract]
pub struct SettlementContract;

#[contractimpl]
impl SettlementContract {
    /// Returns the contract interface version.
    pub fn version() -> u32 {
        1
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, vec, Address, Env, String};

    #[test]
    fn test_version() {
        let env = Env::default();
        let contract_id = env.register(SettlementContract, ());
        let client = SettlementContractClient::new(&env, &contract_id);

        assert_eq!(client.version(), 1);
    }

    #[test]
    fn test_domain_types_construction() {
        let env = Env::default();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let usdc = Address::generate(&env);

        let group = Group {
            id: 1,
            name: String::from_str(&env, "Lisbon Offsite"),
            creator: alice.clone(),
            settlement_token: usdc,
            members: vec![&env, alice.clone(), bob.clone()],
            created_at: 1_765_872_000,
        };
        assert_eq!(group.id, 1);
        assert_eq!(group.members.len(), 2);

        let expense = Expense {
            id: 1,
            group_id: group.id,
            payer: alice.clone(),
            total_amount: 100_000_000,
            participants: vec![&env, alice.clone(), bob.clone()],
            description: String::from_str(&env, "Team dinner"),
            created_at: 1_765_872_060,
        };
        assert_eq!(expense.total_amount, 100_000_000);

        let receipt = SettlementReceipt {
            id: 1,
            group_id: group.id,
            debtor: bob,
            creditor: alice,
            amount: 50_000_000,
            source: SettlementSource::CircleCctp,
            external_ref: String::from_str(&env, "0xabc123"),
            settled_at: 1_765_872_120,
        };
        assert_eq!(receipt.source, SettlementSource::CircleCctp);
        assert_eq!(receipt.amount, 50_000_000);
    }
}
