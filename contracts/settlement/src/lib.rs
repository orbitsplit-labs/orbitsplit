#![no_std]

mod errors;
mod storage;
mod types;

pub use errors::ContractError;
pub use types::{DataKey, Expense, Group, MemberBalance, SettlementReceipt, SettlementSource};

use soroban_sdk::{contract, contractevent, contractimpl, vec, Address, Env, String, Vec};

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GroupCreated {
    #[topic]
    pub group_id: u64,
    pub creator: Address,
    pub settlement_token: Address,
    pub member_count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MemberAdded {
    #[topic]
    pub group_id: u64,
    pub member: Address,
}

/// Core settlement contract for OrbitSplit group expenses.
#[contract]
pub struct SettlementContract;

#[contractimpl]
impl SettlementContract {
    /// Returns the contract interface version.
    pub fn version() -> u32 {
        1
    }

    /// Creates a new expense group with `creator` and deduplicated `initial_members`.
    pub fn create_group(
        env: Env,
        creator: Address,
        name: String,
        settlement_token: Address,
        initial_members: Vec<Address>,
    ) -> Result<u64, ContractError> {
        creator.require_auth();
        if name.is_empty() {
            return Err(ContractError::InvalidInput);
        }

        let mut members: Vec<Address> = vec![&env, creator.clone()];
        for candidate in initial_members.iter() {
            if candidate == creator {
                continue;
            }
            if contains_address(&members, &candidate) {
                return Err(ContractError::AlreadyMember);
            }
            members.push_back(candidate);
        }

        let group_id = storage::next_group_id(&env)?;
        let group = Group {
            id: group_id,
            name,
            creator: creator.clone(),
            settlement_token: settlement_token.clone(),
            members: members.clone(),
            created_at: env.ledger().timestamp(),
        };

        storage::save_group(&env, &group);
        for member in members.iter() {
            storage::set_balance(&env, group_id, &member, 0);
        }

        GroupCreated {
            group_id,
            creator,
            settlement_token,
            member_count: members.len(),
        }
        .publish(&env);

        Ok(group_id)
    }

    /// Adds a new member to an existing group (creator-only).
    pub fn add_member(
        env: Env,
        caller: Address,
        group_id: u64,
        new_member: Address,
    ) -> Result<(), ContractError> {
        caller.require_auth();
        storage::bump_instance(&env);

        let mut group = storage::load_group(&env, group_id)?;
        if caller != group.creator {
            return Err(ContractError::NotAuthorized);
        }
        if contains_address(&group.members, &new_member) {
            return Err(ContractError::AlreadyMember);
        }

        group.members.push_back(new_member.clone());
        storage::save_group(&env, &group);
        storage::set_balance(&env, group_id, &new_member, 0);

        MemberAdded {
            group_id,
            member: new_member,
        }
        .publish(&env);

        Ok(())
    }

    /// Returns a group by ID.
    pub fn get_group(env: Env, group_id: u64) -> Result<Group, ContractError> {
        storage::load_group(&env, group_id)
    }

    /// Returns the total number of created groups.
    pub fn get_group_count(env: Env) -> u64 {
        storage::get_group_count(&env)
    }

    /// Returns a member's net balance in a group.
    pub fn get_balance(env: Env, group_id: u64, member: Address) -> Result<i128, ContractError> {
        let group = storage::load_group(&env, group_id)?;
        if !contains_address(&group.members, &member) {
            return Err(ContractError::NotMember);
        }
        Ok(storage::get_balance(&env, group_id, &member))
    }

    /// Returns net balances for all members of a group.
    pub fn get_group_balances(
        env: Env,
        group_id: u64,
    ) -> Result<Vec<MemberBalance>, ContractError> {
        let group = storage::load_group(&env, group_id)?;
        let mut balances: Vec<MemberBalance> = Vec::new(&env);
        for member in group.members.iter() {
            let net_balance = storage::get_balance(&env, group_id, &member);
            balances.push_back(MemberBalance {
                member,
                net_balance,
            });
        }
        Ok(balances)
    }
}

fn contains_address(list: &Vec<Address>, target: &Address) -> bool {
    for item in list.iter() {
        if &item == target {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, vec, Address, Env, String};

    fn setup() -> (Env, SettlementContractClient<'static>) {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(SettlementContract, ());
        let client = SettlementContractClient::new(&env, &contract_id);
        (env, client)
    }

    #[test]
    fn test_version() {
        let (_env, client) = setup();
        assert_eq!(client.version(), 1);
    }

    #[test]
    fn test_create_group_and_balances() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let usdc = Address::generate(&env);

        let group_id = client.create_group(
            &alice,
            &String::from_str(&env, "Lisbon Offsite"),
            &usdc,
            &vec![&env, alice.clone(), bob.clone()],
        );
        assert_eq!(group_id, 1);
        assert_eq!(client.get_group_count(), 1);

        let group = client.get_group(&1);
        assert_eq!(group.members.len(), 2);
        assert_eq!(group.creator, alice);
        assert_eq!(client.get_balance(&1, &alice), 0);
        assert_eq!(client.get_balance(&1, &bob), 0);

        let balances = client.get_group_balances(&1);
        assert_eq!(balances.len(), 2);
    }

    #[test]
    fn test_create_group_rejects_empty_name_and_duplicate_member() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let usdc = Address::generate(&env);

        let empty_name = client.try_create_group(
            &alice,
            &String::from_str(&env, ""),
            &usdc,
            &vec![&env, bob.clone()],
        );
        assert_eq!(empty_name, Err(Ok(ContractError::InvalidInput)));

        let dup_member = client.try_create_group(
            &alice,
            &String::from_str(&env, "Trip"),
            &usdc,
            &vec![&env, bob.clone(), bob.clone()],
        );
        assert_eq!(dup_member, Err(Ok(ContractError::AlreadyMember)));
    }

    #[test]
    fn test_add_member_authorization_and_duplicates() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let carol = Address::generate(&env);
        let usdc = Address::generate(&env);

        let group_id = client.create_group(
            &alice,
            &String::from_str(&env, "DAO Retreat"),
            &usdc,
            &vec![&env, bob.clone()],
        );

        // Non-creator cannot add member
        let unauth = client.try_add_member(&bob, &group_id, &carol);
        assert_eq!(unauth, Err(Ok(ContractError::NotAuthorized)));

        // Creator can add new member
        client.add_member(&alice, &group_id, &carol);
        let group = client.get_group(&group_id);
        assert_eq!(group.members.len(), 3);
        assert_eq!(client.get_balance(&group_id, &carol), 0);

        // Cannot add existing member again
        let dup = client.try_add_member(&alice, &group_id, &carol);
        assert_eq!(dup, Err(Ok(ContractError::AlreadyMember)));
    }

    #[test]
    fn test_group_not_found_and_not_member() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let stranger = Address::generate(&env);
        let usdc = Address::generate(&env);

        assert_eq!(
            client.try_get_group(&99),
            Err(Ok(ContractError::GroupNotFound))
        );

        let group_id = client.create_group(
            &alice,
            &String::from_str(&env, "Hackathon"),
            &usdc,
            &vec![&env],
        );
        assert_eq!(
            client.try_get_balance(&group_id, &stranger),
            Err(Ok(ContractError::NotMember))
        );
    }
}
