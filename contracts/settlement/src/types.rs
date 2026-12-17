use soroban_sdk::{contracttype, Address, String, Vec};

/// A shared expense group that settles in a single Stellar token.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Group {
    pub id: u64,
    pub name: String,
    pub creator: Address,
    pub settlement_token: Address,
    pub members: Vec<Address>,
    pub created_at: u64,
}

/// An expense recorded by a group member and split across participants.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Expense {
    pub id: u64,
    pub group_id: u64,
    pub payer: Address,
    pub total_amount: i128,
    pub participants: Vec<Address>,
    pub shares: Vec<i128>,
    pub description: String,
    pub created_at: u64,
}

/// Net balance for a single group member in the group's settlement token.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MemberBalance {
    pub member: Address,
    pub net_balance: i128,
}

/// A deterministic settlement transfer suggested to net out group balances.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DebtTransfer {
    pub debtor: Address,
    pub creditor: Address,
    pub amount: i128,
}

/// Payment rail used to settle a group debt.
#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum SettlementSource {
    StellarDirect,
    StellarSwap,
    CircleCctp,
}

/// Verifiable record of a completed settlement between debtor and creditor.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SettlementReceipt {
    pub id: u64,
    pub group_id: u64,
    pub debtor: Address,
    pub creditor: Address,
    pub amount: i128,
    pub source: SettlementSource,
    pub external_ref: String,
    pub settled_at: u64,
}

/// Storage keys for persistent and instance contract state.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    GroupCount,
    Group(u64),
    ExpenseCount(u64),
    Expense(u64, u64),
    Balance(u64, Address),
    ReceiptCount(u64),
    Receipt(u64, u64),
    UsedExternalRef(String),
}
