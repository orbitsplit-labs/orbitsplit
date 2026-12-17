use soroban_sdk::{Address, Env};

use crate::errors::ContractError;
use crate::types::{DataKey, Expense, Group, SettlementReceipt};

/// ~1 day of ledgers at ~5s/ledger.
pub const INSTANCE_BUMP_THRESHOLD: u32 = 17_280;
/// ~30 days of ledgers at ~5s/ledger.
pub const INSTANCE_BUMP_AMOUNT: u32 = 518_400;

pub const PERSISTENT_BUMP_THRESHOLD: u32 = 17_280;
pub const PERSISTENT_BUMP_AMOUNT: u32 = 518_400;

/// Extends the contract instance TTL.
pub fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_BUMP_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, PERSISTENT_BUMP_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
}

/// Returns the total number of created groups.
pub fn get_group_count(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&DataKey::GroupCount)
        .unwrap_or(0)
}

/// Increments and returns the next group ID (1-indexed).
pub fn next_group_id(env: &Env) -> Result<u64, ContractError> {
    let next = get_group_count(env)
        .checked_add(1)
        .ok_or(ContractError::ArithmeticOverflow)?;
    env.storage().instance().set(&DataKey::GroupCount, &next);
    bump_instance(env);
    Ok(next)
}

/// Persists a group in persistent storage and extends its TTL.
pub fn save_group(env: &Env, group: &Group) {
    let key = DataKey::Group(group.id);
    env.storage().persistent().set(&key, group);
    bump_persistent(env, &key);
}

/// Loads a group by ID, returning `GroupNotFound` if absent.
pub fn load_group(env: &Env, group_id: u64) -> Result<Group, ContractError> {
    let key = DataKey::Group(group_id);
    let group = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(ContractError::GroupNotFound)?;
    bump_persistent(env, &key);
    Ok(group)
}

/// Reads a member's net balance in a group (defaults to 0).
pub fn get_balance(env: &Env, group_id: u64, member: &Address) -> i128 {
    let key = DataKey::Balance(group_id, member.clone());
    env.storage().persistent().get(&key).unwrap_or(0)
}

/// Updates a member's net balance in persistent storage and extends its TTL.
pub fn set_balance(env: &Env, group_id: u64, member: &Address, amount: i128) {
    let key = DataKey::Balance(group_id, member.clone());
    env.storage().persistent().set(&key, &amount);
    bump_persistent(env, &key);
}

/// Returns the total number of expenses recorded in a group.
pub fn get_expense_count(env: &Env, group_id: u64) -> u64 {
    let key = DataKey::ExpenseCount(group_id);
    env.storage().persistent().get(&key).unwrap_or(0)
}

/// Increments and returns the next expense ID for a group (1-indexed).
pub fn next_expense_id(env: &Env, group_id: u64) -> Result<u64, ContractError> {
    let key = DataKey::ExpenseCount(group_id);
    let current: u64 = env.storage().persistent().get(&key).unwrap_or(0);
    let next = current
        .checked_add(1)
        .ok_or(ContractError::ArithmeticOverflow)?;
    env.storage().persistent().set(&key, &next);
    bump_persistent(env, &key);
    Ok(next)
}

/// Persists an expense in persistent storage and extends its TTL.
pub fn save_expense(env: &Env, expense: &Expense) {
    let key = DataKey::Expense(expense.group_id, expense.id);
    env.storage().persistent().set(&key, expense);
    bump_persistent(env, &key);
}

/// Loads an expense by group ID and expense ID.
pub fn load_expense(env: &Env, group_id: u64, expense_id: u64) -> Result<Expense, ContractError> {
    let key = DataKey::Expense(group_id, expense_id);
    let expense = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(ContractError::GroupNotFound)?;
    bump_persistent(env, &key);
    Ok(expense)
}

/// Returns the total number of settlement receipts recorded in a group.
pub fn get_receipt_count(env: &Env, group_id: u64) -> u64 {
    let key = DataKey::ReceiptCount(group_id);
    env.storage().persistent().get(&key).unwrap_or(0)
}

/// Increments and returns the next settlement receipt ID for a group (1-indexed).
pub fn next_receipt_id(env: &Env, group_id: u64) -> Result<u64, ContractError> {
    let key = DataKey::ReceiptCount(group_id);
    let current: u64 = env.storage().persistent().get(&key).unwrap_or(0);
    let next = current
        .checked_add(1)
        .ok_or(ContractError::ArithmeticOverflow)?;
    env.storage().persistent().set(&key, &next);
    bump_persistent(env, &key);
    Ok(next)
}

/// Persists a settlement receipt in persistent storage and extends its TTL.
pub fn save_receipt(env: &Env, receipt: &SettlementReceipt) {
    let key = DataKey::Receipt(receipt.group_id, receipt.id);
    env.storage().persistent().set(&key, receipt);
    bump_persistent(env, &key);
}

/// Loads a settlement receipt by group ID and receipt ID.
pub fn load_receipt(
    env: &Env,
    group_id: u64,
    receipt_id: u64,
) -> Result<SettlementReceipt, ContractError> {
    let key = DataKey::Receipt(group_id, receipt_id);
    let receipt = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(ContractError::GroupNotFound)?;
    bump_persistent(env, &key);
    Ok(receipt)
}

/// Checks whether an external settlement reference has already been recorded.
pub fn is_external_ref_used(env: &Env, external_ref: &soroban_sdk::String) -> bool {
    let key = DataKey::UsedExternalRef(external_ref.clone());
    env.storage().persistent().get(&key).unwrap_or(false)
}

/// Marks an external settlement reference as used to prevent replay attacks.
pub fn mark_external_ref_used(env: &Env, external_ref: &soroban_sdk::String) {
    let key = DataKey::UsedExternalRef(external_ref.clone());
    env.storage().persistent().set(&key, &true);
    bump_persistent(env, &key);
}
