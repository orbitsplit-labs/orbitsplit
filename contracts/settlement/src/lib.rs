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

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExpenseRecorded {
    #[topic]
    pub group_id: u64,
    #[topic]
    pub expense_id: u64,
    pub payer: Address,
    pub total_amount: i128,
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

    /// Records an expense split equally across `participants`, distributing any remainder
    /// (1 unit each) deterministically to the first `total_amount % n` participants.
    pub fn record_expense(
        env: Env,
        payer: Address,
        group_id: u64,
        total_amount: i128,
        participants: Vec<Address>,
        description: String,
    ) -> Result<u64, ContractError> {
        payer.require_auth();
        storage::bump_instance(&env);

        let group = validate_expense_inputs(&payer, group_id, total_amount, &participants, &description, &env)?;

        let n = participants.len() as i128;
        let base = total_amount / n;
        let rem = total_amount % n;

        let mut shares: Vec<i128> = Vec::new(&env);
        for (idx, _) in participants.iter().enumerate() {
            let extra = if (idx as i128) < rem { 1 } else { 0 };
            let share = base
                .checked_add(extra)
                .ok_or(ContractError::ArithmeticOverflow)?;
            shares.push_back(share);
        }

        apply_expense(&env, &group, payer, total_amount, participants, shares, description)
    }

    /// Records an expense with explicit per-participant `shares` summing to `total_amount`.
    pub fn record_custom_expense(
        env: Env,
        payer: Address,
        group_id: u64,
        total_amount: i128,
        participants: Vec<Address>,
        shares: Vec<i128>,
        description: String,
    ) -> Result<u64, ContractError> {
        payer.require_auth();
        storage::bump_instance(&env);

        let group = validate_expense_inputs(&payer, group_id, total_amount, &participants, &description, &env)?;
        if participants.len() != shares.len() {
            return Err(ContractError::InvalidSplit);
        }

        let mut sum: i128 = 0;
        for share in shares.iter() {
            if share <= 0 {
                return Err(ContractError::InvalidSplit);
            }
            sum = sum
                .checked_add(share)
                .ok_or(ContractError::ArithmeticOverflow)?;
        }
        if sum != total_amount {
            return Err(ContractError::InvalidSplit);
        }

        apply_expense(&env, &group, payer, total_amount, participants, shares, description)
    }

    /// Returns a recorded expense by group ID and expense ID.
    pub fn get_expense(env: Env, group_id: u64, expense_id: u64) -> Result<Expense, ContractError> {
        storage::load_expense(&env, group_id, expense_id)
    }

    /// Returns the total number of expenses recorded in a group.
    pub fn get_expense_count(env: Env, group_id: u64) -> Result<u64, ContractError> {
        let _ = storage::load_group(&env, group_id)?;
        Ok(storage::get_expense_count(&env, group_id))
    }
}

fn validate_expense_inputs(
    payer: &Address,
    group_id: u64,
    total_amount: i128,
    participants: &Vec<Address>,
    description: &String,
    env: &Env,
) -> Result<Group, ContractError> {
    if total_amount <= 0 {
        return Err(ContractError::InvalidAmount);
    }
    if description.is_empty() {
        return Err(ContractError::InvalidInput);
    }
    if participants.is_empty() {
        return Err(ContractError::InvalidSplit);
    }

    let group = storage::load_group(env, group_id)?;
    if !contains_address(&group.members, payer) {
        return Err(ContractError::NotMember);
    }

    let mut seen: Vec<Address> = Vec::new(env);
    for participant in participants.iter() {
        if !contains_address(&group.members, &participant) {
            return Err(ContractError::NotMember);
        }
        if contains_address(&seen, &participant) {
            return Err(ContractError::InvalidSplit);
        }
        seen.push_back(participant);
    }

    Ok(group)
}

fn apply_expense(
    env: &Env,
    group: &Group,
    payer: Address,
    total_amount: i128,
    participants: Vec<Address>,
    shares: Vec<i128>,
    description: String,
) -> Result<u64, ContractError> {
    let payer_bal = storage::get_balance(env, group.id, &payer)
        .checked_add(total_amount)
        .ok_or(ContractError::ArithmeticOverflow)?;
    storage::set_balance(env, group.id, &payer, payer_bal);

    for (participant, share) in participants.iter().zip(shares.iter()) {
        let current = storage::get_balance(env, group.id, &participant);
        let updated = current
            .checked_sub(share)
            .ok_or(ContractError::ArithmeticOverflow)?;
        storage::set_balance(env, group.id, &participant, updated);
    }

    let expense_id = storage::next_expense_id(env, group.id)?;
    let expense = Expense {
        id: expense_id,
        group_id: group.id,
        payer: payer.clone(),
        total_amount,
        participants,
        shares,
        description,
        created_at: env.ledger().timestamp(),
    };
    storage::save_expense(env, &expense);

    ExpenseRecorded {
        group_id: group.id,
        expense_id,
        payer,
        total_amount,
    }
    .publish(env);

    Ok(expense_id)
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

    #[test]
    fn test_equal_expense_exact_and_remainder() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let carol = Address::generate(&env);
        let usdc = Address::generate(&env);

        let group_id = client.create_group(
            &alice,
            &String::from_str(&env, "Lisbon"),
            &usdc,
            &vec![&env, bob.clone(), carol.clone()],
        );

        // Exact split: 100 across 2 (alice paid, alice & bob split -> +50, -50)
        let exp1 = client.record_expense(
            &alice,
            &group_id,
            &100,
            &vec![&env, alice.clone(), bob.clone()],
            &String::from_str(&env, "Cab"),
        );
        assert_eq!(exp1, 1);
        assert_eq!(client.get_balance(&group_id, &alice), 50);
        assert_eq!(client.get_balance(&group_id, &bob), -50);

        // Remainder split: 100 across 3 (bob paid, shares [34, 33, 33])
        let exp2 = client.record_expense(
            &bob,
            &group_id,
            &100,
            &vec![&env, alice.clone(), bob.clone(), carol.clone()],
            &String::from_str(&env, "Dinner"),
        );
        assert_eq!(exp2, 2);
        assert_eq!(client.get_expense_count(&group_id), 2);

        let stored = client.get_expense(&group_id, &exp2);
        assert_eq!(stored.shares, vec![&env, 34, 33, 33]);

        // Net balances: alice = 50 - 34 = 16; bob = -50 + 100 - 33 = 17; carol = -33
        let bal_a = client.get_balance(&group_id, &alice);
        let bal_b = client.get_balance(&group_id, &bob);
        let bal_c = client.get_balance(&group_id, &carol);
        assert_eq!(bal_a, 16);
        assert_eq!(bal_b, 17);
        assert_eq!(bal_c, -33);
        assert_eq!(bal_a + bal_b + bal_c, 0);
    }

    #[test]
    fn test_custom_expense_and_validation() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        let stranger = Address::generate(&env);
        let usdc = Address::generate(&env);

        let group_id = client.create_group(
            &alice,
            &String::from_str(&env, "Offsite"),
            &usdc,
            &vec![&env, bob.clone()],
        );

        let exp_id = client.record_custom_expense(
            &alice,
            &group_id,
            &100,
            &vec![&env, alice.clone(), bob.clone()],
            &vec![&env, 30, 70],
            &String::from_str(&env, "Hotel"),
        );
        assert_eq!(exp_id, 1);
        assert_eq!(client.get_balance(&group_id, &alice), 70);
        assert_eq!(client.get_balance(&group_id, &bob), -70);

        // Mismatched shares length
        assert_eq!(
            client.try_record_custom_expense(
                &alice,
                &group_id,
                &100,
                &vec![&env, alice.clone(), bob.clone()],
                &vec![&env, 100],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::InvalidSplit))
        );

        // Sum != total_amount
        assert_eq!(
            client.try_record_custom_expense(
                &alice,
                &group_id,
                &100,
                &vec![&env, alice.clone(), bob.clone()],
                &vec![&env, 40, 50],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::InvalidSplit))
        );

        // Zero share
        assert_eq!(
            client.try_record_custom_expense(
                &alice,
                &group_id,
                &100,
                &vec![&env, alice.clone(), bob.clone()],
                &vec![&env, 0, 100],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::InvalidSplit))
        );

        // Non-member payer, non-member participant, duplicate participant, empty participants, non-positive amount
        assert_eq!(
            client.try_record_expense(
                &stranger,
                &group_id,
                &50,
                &vec![&env, alice.clone()],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::NotMember))
        );
        assert_eq!(
            client.try_record_expense(
                &alice,
                &group_id,
                &50,
                &vec![&env, stranger],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::NotMember))
        );
        assert_eq!(
            client.try_record_expense(
                &alice,
                &group_id,
                &50,
                &vec![&env, bob.clone(), bob.clone()],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::InvalidSplit))
        );
        assert_eq!(
            client.try_record_expense(
                &alice,
                &group_id,
                &50,
                &vec![&env],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::InvalidSplit))
        );
        assert_eq!(
            client.try_record_expense(
                &alice,
                &group_id,
                &0,
                &vec![&env, bob],
                &String::from_str(&env, "Bad"),
            ),
            Err(Ok(ContractError::InvalidAmount))
        );
    }
}
