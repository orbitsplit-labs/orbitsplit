use soroban_sdk::contracterror;

/// Errors returned by the OrbitSplit settlement contract.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum ContractError {
    NotAuthorized = 1,
    GroupNotFound = 2,
    AlreadyMember = 3,
    NotMember = 4,
    InvalidAmount = 5,
    InvalidSplit = 6,
    ZeroDebt = 7,
    DuplicateReceipt = 8,
    ArithmeticOverflow = 9,
    InvalidInput = 10,
}
