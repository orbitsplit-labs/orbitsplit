import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}


export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CCCLG7THRAOQCYOQKMWPQEQS27AZEXVJZUNLDAKRJ3TUIRYDIXVQT7RT",
  }
} as const






/**
 * A shared expense group that settles in a single Stellar token.
 */
export interface Group {
  created_at: u64;
  creator: string;
  id: u64;
  members: Array<string>;
  name: string;
  settlement_token: string;
}


/**
 * An expense recorded by a group member and split across participants.
 */
export interface Expense {
  created_at: u64;
  description: string;
  group_id: u64;
  id: u64;
  participants: Array<string>;
  payer: string;
  shares: Array<i128>;
  total_amount: i128;
}


/**
 * A deterministic settlement transfer suggested to net out group balances.
 */
export interface DebtTransfer {
  amount: i128;
  creditor: string;
  debtor: string;
}


/**
 * Net balance for a single group member in the group's settlement token.
 */
export interface MemberBalance {
  member: string;
  net_balance: i128;
}

/**
 * Payment rail used to settle a group debt.
 */
export type SettlementSource = {tag: "StellarDirect", values: void} | {tag: "StellarSwap", values: void} | {tag: "CircleCctp", values: void};


/**
 * Verifiable record of a completed settlement between debtor and creditor.
 */
export interface SettlementReceipt {
  amount: i128;
  creditor: string;
  debtor: string;
  external_ref: string;
  group_id: u64;
  id: u64;
  settled_at: u64;
  source: SettlementSource;
}

/**
 * Errors returned by the OrbitSplit settlement contract.
 */
export const ContractError = {
  1: {message:"NotAuthorized"},
  2: {message:"GroupNotFound"},
  3: {message:"AlreadyMember"},
  4: {message:"NotMember"},
  5: {message:"InvalidAmount"},
  6: {message:"InvalidSplit"},
  7: {message:"ZeroDebt"},
  8: {message:"DuplicateReceipt"},
  9: {message:"ArithmeticOverflow"},
  10: {message:"InvalidInput"}
}

export interface Client {
  /**
   * Construct and simulate a version transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns the contract interface version.
   */
  version: (options?: MethodOptions) => Promise<AssembledTransaction<u32>>

  /**
   * Construct and simulate a get_group transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns a group by ID.
   */
  get_group: ({group_id}: {group_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Group>>>

  /**
   * Construct and simulate a add_member transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Adds a new member to an existing group (creator-only).
   */
  add_member: ({caller, group_id, new_member}: {caller: string, group_id: u64, new_member: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_balance transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns a member's net balance in a group.
   */
  get_balance: ({group_id, member}: {group_id: u64, member: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a get_expense transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns a recorded expense by group ID and expense ID.
   */
  get_expense: ({group_id, expense_id}: {group_id: u64, expense_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Expense>>>

  /**
   * Construct and simulate a get_receipt transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns a settlement receipt by group ID and receipt ID.
   */
  get_receipt: ({group_id, receipt_id}: {group_id: u64, receipt_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<SettlementReceipt>>>

  /**
   * Construct and simulate a create_group transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Creates a new expense group with `creator` and deduplicated `initial_members`.
   */
  create_group: ({creator, name, settlement_token, initial_members}: {creator: string, name: string, settlement_token: string, initial_members: Array<string>}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a settle_direct transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Settles a debt directly on Stellar by transferring `group.settlement_token` from `debtor`
   * to `creditor` and recording a `StellarDirect` receipt.
   */
  settle_direct: ({debtor, group_id, creditor, amount}: {debtor: string, group_id: u64, creditor: string, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a record_expense transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Records an expense split equally across `participants`, distributing any remainder
   * (1 unit each) deterministically to the first `total_amount % n` participants.
   */
  record_expense: ({payer, group_id, total_amount, participants, description}: {payer: string, group_id: u64, total_amount: i128, participants: Array<string>, description: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a get_group_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns the total number of created groups.
   */
  get_group_count: (options?: MethodOptions) => Promise<AssembledTransaction<u64>>

  /**
   * Construct and simulate a get_expense_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns the total number of expenses recorded in a group.
   */
  get_expense_count: ({group_id}: {group_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a get_receipt_count transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns the total number of settlement receipts recorded in a group.
   */
  get_receipt_count: ({group_id}: {group_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a get_group_balances transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns net balances for all members of a group.
   */
  get_group_balances: ({group_id}: {group_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Array<MemberBalance>>>>

  /**
   * Construct and simulate a get_settlement_plan transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Computes a deterministic list of transfers that settle all net balances in a group.
   */
  get_settlement_plan: ({group_id}: {group_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Array<DebtTransfer>>>>

  /**
   * Construct and simulate a is_external_ref_used transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Returns whether an external settlement reference has already been recorded.
   */
  is_external_ref_used: ({external_ref}: {external_ref: string}, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>

  /**
   * Construct and simulate a record_custom_expense transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Records an expense with explicit per-participant `shares` summing to `total_amount`.
   */
  record_custom_expense: ({payer, group_id, total_amount, participants, shares, description}: {payer: string, group_id: u64, total_amount: i128, participants: Array<string>, shares: Array<i128>, description: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a record_settlement_receipt transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Records an external settlement completed via `StellarSwap` or `CircleCctp` with
   * replay protection on `external_ref`.
   */
  record_settlement_receipt: ({caller, group_id, debtor, creditor, amount, source, external_ref}: {caller: string, group_id: u64, debtor: string, creditor: string, amount: i128, source: SettlementSource, external_ref: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAABQAAAAAAAAAAAAAAC01lbWJlckFkZGVkAAAAAAEAAAAMbWVtYmVyX2FkZGVkAAAAAgAAAAAAAAAIZ3JvdXBfaWQAAAAGAAAAAQAAAAAAAAAGbWVtYmVyAAAAAAATAAAAAAAAAAI=",
        "AAAABQAAAAAAAAAAAAAADEdyb3VwQ3JlYXRlZAAAAAEAAAANZ3JvdXBfY3JlYXRlZAAAAAAAAAQAAAAAAAAACGdyb3VwX2lkAAAABgAAAAEAAAAAAAAAB2NyZWF0b3IAAAAAEwAAAAAAAAAAAAAAEHNldHRsZW1lbnRfdG9rZW4AAAATAAAAAAAAAAAAAAAMbWVtYmVyX2NvdW50AAAABAAAAAAAAAAC",
        "AAAABQAAAAAAAAAAAAAAD0V4cGVuc2VSZWNvcmRlZAAAAAABAAAAEGV4cGVuc2VfcmVjb3JkZWQAAAAEAAAAAAAAAAhncm91cF9pZAAAAAYAAAABAAAAAAAAAApleHBlbnNlX2lkAAAAAAAGAAAAAQAAAAAAAAAFcGF5ZXIAAAAAAAATAAAAAAAAAAAAAAAMdG90YWxfYW1vdW50AAAACwAAAAAAAAAC",
        "AAAABQAAAAAAAAAAAAAAElNldHRsZW1lbnRSZWNvcmRlZAAAAAAAAQAAABNzZXR0bGVtZW50X3JlY29yZGVkAAAAAAYAAAAAAAAACGdyb3VwX2lkAAAABgAAAAEAAAAAAAAACnJlY2VpcHRfaWQAAAAAAAYAAAABAAAAAAAAAAZkZWJ0b3IAAAAAABMAAAAAAAAAAAAAAAhjcmVkaXRvcgAAABMAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAAAAAAZzb3VyY2UAAAAAB9AAAAAQU2V0dGxlbWVudFNvdXJjZQAAAAAAAAAC",
        "AAAAAAAAACdSZXR1cm5zIHRoZSBjb250cmFjdCBpbnRlcmZhY2UgdmVyc2lvbi4AAAAAB3ZlcnNpb24AAAAAAAAAAAEAAAAE",
        "AAAAAAAAABZSZXR1cm5zIGEgZ3JvdXAgYnkgSUQuAAAAAAAJZ2V0X2dyb3VwAAAAAAAAAQAAAAAAAAAIZ3JvdXBfaWQAAAAGAAAAAQAAA+kAAAfQAAAABUdyb3VwAAAAAAAH0AAAAA1Db250cmFjdEVycm9yAAAA",
        "AAAAAAAAADZBZGRzIGEgbmV3IG1lbWJlciB0byBhbiBleGlzdGluZyBncm91cCAoY3JlYXRvci1vbmx5KS4AAAAAAAphZGRfbWVtYmVyAAAAAAADAAAAAAAAAAZjYWxsZXIAAAAAABMAAAAAAAAACGdyb3VwX2lkAAAABgAAAAAAAAAKbmV3X21lbWJlcgAAAAAAEwAAAAEAAAPpAAAAAgAAB9AAAAANQ29udHJhY3RFcnJvcgAAAA==",
        "AAAAAAAAACpSZXR1cm5zIGEgbWVtYmVyJ3MgbmV0IGJhbGFuY2UgaW4gYSBncm91cC4AAAAAAAtnZXRfYmFsYW5jZQAAAAACAAAAAAAAAAhncm91cF9pZAAAAAYAAAAAAAAABm1lbWJlcgAAAAAAEwAAAAEAAAPpAAAACwAAB9AAAAANQ29udHJhY3RFcnJvcgAAAA==",
        "AAAAAAAAADZSZXR1cm5zIGEgcmVjb3JkZWQgZXhwZW5zZSBieSBncm91cCBJRCBhbmQgZXhwZW5zZSBJRC4AAAAAAAtnZXRfZXhwZW5zZQAAAAACAAAAAAAAAAhncm91cF9pZAAAAAYAAAAAAAAACmV4cGVuc2VfaWQAAAAAAAYAAAABAAAD6QAAB9AAAAAHRXhwZW5zZQAAAAfQAAAADUNvbnRyYWN0RXJyb3IAAAA=",
        "AAAAAAAAADhSZXR1cm5zIGEgc2V0dGxlbWVudCByZWNlaXB0IGJ5IGdyb3VwIElEIGFuZCByZWNlaXB0IElELgAAAAtnZXRfcmVjZWlwdAAAAAACAAAAAAAAAAhncm91cF9pZAAAAAYAAAAAAAAACnJlY2VpcHRfaWQAAAAAAAYAAAABAAAD6QAAB9AAAAARU2V0dGxlbWVudFJlY2VpcHQAAAAAAAfQAAAADUNvbnRyYWN0RXJyb3IAAAA=",
        "AAAAAAAAAE5DcmVhdGVzIGEgbmV3IGV4cGVuc2UgZ3JvdXAgd2l0aCBgY3JlYXRvcmAgYW5kIGRlZHVwbGljYXRlZCBgaW5pdGlhbF9tZW1iZXJzYC4AAAAAAAxjcmVhdGVfZ3JvdXAAAAAEAAAAAAAAAAdjcmVhdG9yAAAAABMAAAAAAAAABG5hbWUAAAAQAAAAAAAAABBzZXR0bGVtZW50X3Rva2VuAAAAEwAAAAAAAAAPaW5pdGlhbF9tZW1iZXJzAAAAA+oAAAATAAAAAQAAA+kAAAAGAAAH0AAAAA1Db250cmFjdEVycm9yAAAA",
        "AAAAAAAAAJBTZXR0bGVzIGEgZGVidCBkaXJlY3RseSBvbiBTdGVsbGFyIGJ5IHRyYW5zZmVycmluZyBgZ3JvdXAuc2V0dGxlbWVudF90b2tlbmAgZnJvbSBgZGVidG9yYAp0byBgY3JlZGl0b3JgIGFuZCByZWNvcmRpbmcgYSBgU3RlbGxhckRpcmVjdGAgcmVjZWlwdC4AAAANc2V0dGxlX2RpcmVjdAAAAAAAAAQAAAAAAAAABmRlYnRvcgAAAAAAEwAAAAAAAAAIZ3JvdXBfaWQAAAAGAAAAAAAAAAhjcmVkaXRvcgAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAABgAAB9AAAAANQ29udHJhY3RFcnJvcgAAAA==",
        "AAAAAAAAAKBSZWNvcmRzIGFuIGV4cGVuc2Ugc3BsaXQgZXF1YWxseSBhY3Jvc3MgYHBhcnRpY2lwYW50c2AsIGRpc3RyaWJ1dGluZyBhbnkgcmVtYWluZGVyCigxIHVuaXQgZWFjaCkgZGV0ZXJtaW5pc3RpY2FsbHkgdG8gdGhlIGZpcnN0IGB0b3RhbF9hbW91bnQgJSBuYCBwYXJ0aWNpcGFudHMuAAAADnJlY29yZF9leHBlbnNlAAAAAAAFAAAAAAAAAAVwYXllcgAAAAAAABMAAAAAAAAACGdyb3VwX2lkAAAABgAAAAAAAAAMdG90YWxfYW1vdW50AAAACwAAAAAAAAAMcGFydGljaXBhbnRzAAAD6gAAABMAAAAAAAAAC2Rlc2NyaXB0aW9uAAAAABAAAAABAAAD6QAAAAYAAAfQAAAADUNvbnRyYWN0RXJyb3IAAAA=",
        "AAAAAAAAACtSZXR1cm5zIHRoZSB0b3RhbCBudW1iZXIgb2YgY3JlYXRlZCBncm91cHMuAAAAAA9nZXRfZ3JvdXBfY291bnQAAAAAAAAAAAEAAAAG",
        "AAAAAAAAADlSZXR1cm5zIHRoZSB0b3RhbCBudW1iZXIgb2YgZXhwZW5zZXMgcmVjb3JkZWQgaW4gYSBncm91cC4AAAAAAAARZ2V0X2V4cGVuc2VfY291bnQAAAAAAAABAAAAAAAAAAhncm91cF9pZAAAAAYAAAABAAAD6QAAAAYAAAfQAAAADUNvbnRyYWN0RXJyb3IAAAA=",
        "AAAAAAAAAERSZXR1cm5zIHRoZSB0b3RhbCBudW1iZXIgb2Ygc2V0dGxlbWVudCByZWNlaXB0cyByZWNvcmRlZCBpbiBhIGdyb3VwLgAAABFnZXRfcmVjZWlwdF9jb3VudAAAAAAAAAEAAAAAAAAACGdyb3VwX2lkAAAABgAAAAEAAAPpAAAABgAAB9AAAAANQ29udHJhY3RFcnJvcgAAAA==",
        "AAAAAAAAADBSZXR1cm5zIG5ldCBiYWxhbmNlcyBmb3IgYWxsIG1lbWJlcnMgb2YgYSBncm91cC4AAAASZ2V0X2dyb3VwX2JhbGFuY2VzAAAAAAABAAAAAAAAAAhncm91cF9pZAAAAAYAAAABAAAD6QAAA+oAAAfQAAAADU1lbWJlckJhbGFuY2UAAAAAAAfQAAAADUNvbnRyYWN0RXJyb3IAAAA=",
        "AAAAAAAAAFNDb21wdXRlcyBhIGRldGVybWluaXN0aWMgbGlzdCBvZiB0cmFuc2ZlcnMgdGhhdCBzZXR0bGUgYWxsIG5ldCBiYWxhbmNlcyBpbiBhIGdyb3VwLgAAAAATZ2V0X3NldHRsZW1lbnRfcGxhbgAAAAABAAAAAAAAAAhncm91cF9pZAAAAAYAAAABAAAD6QAAA+oAAAfQAAAADERlYnRUcmFuc2ZlcgAAB9AAAAANQ29udHJhY3RFcnJvcgAAAA==",
        "AAAAAAAAAEtSZXR1cm5zIHdoZXRoZXIgYW4gZXh0ZXJuYWwgc2V0dGxlbWVudCByZWZlcmVuY2UgaGFzIGFscmVhZHkgYmVlbiByZWNvcmRlZC4AAAAAFGlzX2V4dGVybmFsX3JlZl91c2VkAAAAAQAAAAAAAAAMZXh0ZXJuYWxfcmVmAAAAEAAAAAEAAAAB",
        "AAAAAAAAAFRSZWNvcmRzIGFuIGV4cGVuc2Ugd2l0aCBleHBsaWNpdCBwZXItcGFydGljaXBhbnQgYHNoYXJlc2Agc3VtbWluZyB0byBgdG90YWxfYW1vdW50YC4AAAAVcmVjb3JkX2N1c3RvbV9leHBlbnNlAAAAAAAABgAAAAAAAAAFcGF5ZXIAAAAAAAATAAAAAAAAAAhncm91cF9pZAAAAAYAAAAAAAAADHRvdGFsX2Ftb3VudAAAAAsAAAAAAAAADHBhcnRpY2lwYW50cwAAA+oAAAATAAAAAAAAAAZzaGFyZXMAAAAAA+oAAAALAAAAAAAAAAtkZXNjcmlwdGlvbgAAAAAQAAAAAQAAA+kAAAAGAAAH0AAAAA1Db250cmFjdEVycm9yAAAA",
        "AAAAAAAAAHRSZWNvcmRzIGFuIGV4dGVybmFsIHNldHRsZW1lbnQgY29tcGxldGVkIHZpYSBgU3RlbGxhclN3YXBgIG9yIGBDaXJjbGVDY3RwYCB3aXRoCnJlcGxheSBwcm90ZWN0aW9uIG9uIGBleHRlcm5hbF9yZWZgLgAAABlyZWNvcmRfc2V0dGxlbWVudF9yZWNlaXB0AAAAAAAABwAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAAAAAAhncm91cF9pZAAAAAYAAAAAAAAABmRlYnRvcgAAAAAAEwAAAAAAAAAIY3JlZGl0b3IAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAABnNvdXJjZQAAAAAH0AAAABBTZXR0bGVtZW50U291cmNlAAAAAAAAAAxleHRlcm5hbF9yZWYAAAAQAAAAAQAAA+kAAAAGAAAH0AAAAA1Db250cmFjdEVycm9yAAAA",
        "AAAAAQAAAD5BIHNoYXJlZCBleHBlbnNlIGdyb3VwIHRoYXQgc2V0dGxlcyBpbiBhIHNpbmdsZSBTdGVsbGFyIHRva2VuLgAAAAAAAAAAAAVHcm91cAAAAAAAAAYAAAAAAAAACmNyZWF0ZWRfYXQAAAAAAAYAAAAAAAAAB2NyZWF0b3IAAAAAEwAAAAAAAAACaWQAAAAAAAYAAAAAAAAAB21lbWJlcnMAAAAD6gAAABMAAAAAAAAABG5hbWUAAAAQAAAAAAAAABBzZXR0bGVtZW50X3Rva2VuAAAAEw==",
        "AAAAAQAAAERBbiBleHBlbnNlIHJlY29yZGVkIGJ5IGEgZ3JvdXAgbWVtYmVyIGFuZCBzcGxpdCBhY3Jvc3MgcGFydGljaXBhbnRzLgAAAAAAAAAHRXhwZW5zZQAAAAAIAAAAAAAAAApjcmVhdGVkX2F0AAAAAAAGAAAAAAAAAAtkZXNjcmlwdGlvbgAAAAAQAAAAAAAAAAhncm91cF9pZAAAAAYAAAAAAAAAAmlkAAAAAAAGAAAAAAAAAAxwYXJ0aWNpcGFudHMAAAPqAAAAEwAAAAAAAAAFcGF5ZXIAAAAAAAATAAAAAAAAAAZzaGFyZXMAAAAAA+oAAAALAAAAAAAAAAx0b3RhbF9hbW91bnQAAAAL",
        "AAAAAQAAAEhBIGRldGVybWluaXN0aWMgc2V0dGxlbWVudCB0cmFuc2ZlciBzdWdnZXN0ZWQgdG8gbmV0IG91dCBncm91cCBiYWxhbmNlcy4AAAAAAAAADERlYnRUcmFuc2ZlcgAAAAMAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAIY3JlZGl0b3IAAAATAAAAAAAAAAZkZWJ0b3IAAAAAABM=",
        "AAAAAQAAAEZOZXQgYmFsYW5jZSBmb3IgYSBzaW5nbGUgZ3JvdXAgbWVtYmVyIGluIHRoZSBncm91cCdzIHNldHRsZW1lbnQgdG9rZW4uAAAAAAAAAAAADU1lbWJlckJhbGFuY2UAAAAAAAACAAAAAAAAAAZtZW1iZXIAAAAAABMAAAAAAAAAC25ldF9iYWxhbmNlAAAAAAs=",
        "AAAAAgAAAClQYXltZW50IHJhaWwgdXNlZCB0byBzZXR0bGUgYSBncm91cCBkZWJ0LgAAAAAAAAAAAAAQU2V0dGxlbWVudFNvdXJjZQAAAAMAAAAAAAAAAAAAAA1TdGVsbGFyRGlyZWN0AAAAAAAAAAAAAAAAAAALU3RlbGxhclN3YXAAAAAAAAAAAAAAAAAKQ2lyY2xlQ2N0cAAA",
        "AAAAAQAAAEhWZXJpZmlhYmxlIHJlY29yZCBvZiBhIGNvbXBsZXRlZCBzZXR0bGVtZW50IGJldHdlZW4gZGVidG9yIGFuZCBjcmVkaXRvci4AAAAAAAAAEVNldHRsZW1lbnRSZWNlaXB0AAAAAAAACAAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAhjcmVkaXRvcgAAABMAAAAAAAAABmRlYnRvcgAAAAAAEwAAAAAAAAAMZXh0ZXJuYWxfcmVmAAAAEAAAAAAAAAAIZ3JvdXBfaWQAAAAGAAAAAAAAAAJpZAAAAAAABgAAAAAAAAAKc2V0dGxlZF9hdAAAAAAABgAAAAAAAAAGc291cmNlAAAAAAfQAAAAEFNldHRsZW1lbnRTb3VyY2U=",
        "AAAABAAAADZFcnJvcnMgcmV0dXJuZWQgYnkgdGhlIE9yYml0U3BsaXQgc2V0dGxlbWVudCBjb250cmFjdC4AAAAAAAAAAAANQ29udHJhY3RFcnJvcgAAAAAAAAoAAAAAAAAADU5vdEF1dGhvcml6ZWQAAAAAAAABAAAAAAAAAA1Hcm91cE5vdEZvdW5kAAAAAAAAAgAAAAAAAAANQWxyZWFkeU1lbWJlcgAAAAAAAAMAAAAAAAAACU5vdE1lbWJlcgAAAAAAAAQAAAAAAAAADUludmFsaWRBbW91bnQAAAAAAAAFAAAAAAAAAAxJbnZhbGlkU3BsaXQAAAAGAAAAAAAAAAhaZXJvRGVidAAAAAcAAAAAAAAAEER1cGxpY2F0ZVJlY2VpcHQAAAAIAAAAAAAAABJBcml0aG1ldGljT3ZlcmZsb3cAAAAAAAkAAAAAAAAADEludmFsaWRJbnB1dAAAAAo=" ]),
      options
    )
  }
  public readonly fromJSON = {
    version: this.txFromJSON<u32>,
        get_group: this.txFromJSON<Result<Group>>,
        add_member: this.txFromJSON<Result<void>>,
        get_balance: this.txFromJSON<Result<i128>>,
        get_expense: this.txFromJSON<Result<Expense>>,
        get_receipt: this.txFromJSON<Result<SettlementReceipt>>,
        create_group: this.txFromJSON<Result<u64>>,
        settle_direct: this.txFromJSON<Result<u64>>,
        record_expense: this.txFromJSON<Result<u64>>,
        get_group_count: this.txFromJSON<u64>,
        get_expense_count: this.txFromJSON<Result<u64>>,
        get_receipt_count: this.txFromJSON<Result<u64>>,
        get_group_balances: this.txFromJSON<Result<Array<MemberBalance>>>,
        get_settlement_plan: this.txFromJSON<Result<Array<DebtTransfer>>>,
        is_external_ref_used: this.txFromJSON<boolean>,
        record_custom_expense: this.txFromJSON<Result<u64>>,
        record_settlement_receipt: this.txFromJSON<Result<u64>>
  }
}