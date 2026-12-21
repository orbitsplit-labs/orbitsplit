import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { ORBITSPLIT_CONFIG } from "@/lib/config";

export interface GroupData {
  id: number;
  name: string;
  creator: string;
  settlementToken: string;
  members: string[];
  createdAt: number;
}

export interface ExpenseData {
  id: number;
  groupId: number;
  payer: string;
  totalAmount: bigint;
  participants: string[];
  shares: bigint[];
  description: string;
  createdAt: number;
}

export interface MemberBalanceData {
  member: string;
  netBalance: bigint;
}

export interface DebtTransferData {
  debtor: string;
  creditor: string;
  amount: bigint;
}

export type SettlementSourceKind =
  | "StellarDirect"
  | "StellarSwap"
  | "CircleCctp";

export interface SettlementReceiptData {
  id: number;
  groupId: number;
  debtor: string;
  creditor: string;
  amount: bigint;
  source: SettlementSourceKind;
  externalRef: string;
  settledAt: number;
}

export interface ContractWriteResult<T> {
  txHash: string;
  value: T;
}

const READONLY_DUMMY_ACCOUNT =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const CONTRACT_ERRORS: Record<number, string> = {
  1: "Not authorized to perform this action.",
  2: "Group or record not found.",
  3: "Address is already a member of this group.",
  4: "Address is not a member of this group.",
  5: "Invalid amount.",
  6: "Invalid expense split.",
  7: "No outstanding debt between these members.",
  8: "Duplicate settlement receipt (external reference already used).",
  9: "Arithmetic overflow.",
  10: "Invalid input.",
};

function parseContractError(raw: string): string {
  const match = raw.match(/Error\(Contract,\s*#(\d+)\)/);
  if (match) {
    const code = Number(match[1]);
    if (CONTRACT_ERRORS[code]) {
      return `${CONTRACT_ERRORS[code]} (Contract #${code})`;
    }
  }
  return raw;
}

export function isValidStellarAccount(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address.trim());
}

export function isValidStellarContract(address: string): boolean {
  return StrKey.isValidContract(address.trim());
}

function getRpcServer(): rpc.Server {
  return new rpc.Server(ORBITSPLIT_CONFIG.stellarRpcUrl);
}

function getContract(): Contract {
  return new Contract(ORBITSPLIT_CONFIG.settlementContractId);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function simulateRead(
  method: string,
  args: xdr.ScVal[] = []
): Promise<unknown> {
  const server = getRpcServer();
  const contract = getContract();
  const account = new Account(READONLY_DUMMY_ACCOUNT, "0");

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: ORBITSPLIT_CONFIG.stellarNetworkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    const errText =
      "error" in sim && sim.error
        ? String(sim.error)
        : `Simulation failed for ${method}`;
    throw new Error(parseContractError(errText));
  }

  return scValToNative(sim.result.retval);
}

async function invokeWrite<T>(
  sourceAddress: string,
  signTx: (xdr: string) => Promise<string>,
  method: string,
  args: xdr.ScVal[],
  decodeResult: (native: unknown) => T
): Promise<ContractWriteResult<T>> {
  const server = getRpcServer();
  const contract = getContract();
  const account = await server.getAccount(sourceAddress);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: ORBITSPLIT_CONFIG.stellarNetworkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    const errText =
      "error" in sim && sim.error
        ? String(sim.error)
        : `Simulation failed for ${method}`;
    throw new Error(parseContractError(errText));
  }

  const assembled = rpc.assembleTransaction(tx, sim).build();
  const signedXdr = await signTx(assembled.toXDR());
  const signedTx = TransactionBuilder.fromXDR(
    signedXdr,
    ORBITSPLIT_CONFIG.stellarNetworkPassphrase
  );

  const sendResp = await server.sendTransaction(signedTx);
  if (sendResp.status === "ERROR") {
    throw new Error(
      `Transaction rejected by RPC (${sendResp.hash}). Check simulation or balance.`
    );
  }

  for (let attempt = 0; attempt < 25; attempt++) {
    const txResp = await server.getTransaction(sendResp.hash);
    if (txResp.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const native = txResp.returnValue
        ? scValToNative(txResp.returnValue)
        : undefined;
      return {
        txHash: sendResp.hash,
        value: decodeResult(native),
      };
    }
    if (txResp.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${sendResp.hash} failed on-chain.`);
    }
    await sleep(1200);
  }

  throw new Error(
    `Timed out waiting for transaction ${sendResp.hash} confirmation.`
  );
}

function toRecord(val: unknown): Record<string, unknown> {
  if (!val || typeof val !== "object") {
    throw new Error("Unexpected contract return shape.");
  }
  return val as Record<string, unknown>;
}

function decodeGroup(raw: unknown): GroupData {
  const r = toRecord(raw);
  return {
    id: Number(r.id),
    name: String(r.name),
    creator: String(r.creator),
    settlementToken: String(r.settlement_token),
    members: Array.isArray(r.members) ? r.members.map(String) : [],
    createdAt: Number(r.created_at),
  };
}

function decodeExpense(raw: unknown): ExpenseData {
  const r = toRecord(raw);
  return {
    id: Number(r.id),
    groupId: Number(r.group_id),
    payer: String(r.payer),
    totalAmount: BigInt(r.total_amount as bigint | number | string),
    participants: Array.isArray(r.participants) ? r.participants.map(String) : [],
    shares: Array.isArray(r.shares)
      ? r.shares.map((s) => BigInt(s as bigint | number | string))
      : [],
    description: String(r.description),
    createdAt: Number(r.created_at),
  };
}

function decodeSettlementSource(raw: unknown): SettlementSourceKind {
  let tag = "";
  if (typeof raw === "string") {
    tag = raw;
  } else if (Array.isArray(raw) && raw.length > 0) {
    tag = String(raw[0]);
  } else if (raw && typeof raw === "object" && "tag" in raw) {
    tag = String((raw as { tag: unknown }).tag);
  }

  if (tag === "StellarSwap" || tag === "CircleCctp") {
    return tag;
  }
  return "StellarDirect";
}

function decodeReceipt(raw: unknown): SettlementReceiptData {
  const r = toRecord(raw);
  return {
    id: Number(r.id),
    groupId: Number(r.group_id),
    debtor: String(r.debtor),
    creditor: String(r.creditor),
    amount: BigInt(r.amount as bigint | number | string),
    source: decodeSettlementSource(r.source),
    externalRef: String(r.external_ref ?? ""),
    settledAt: Number(r.settled_at),
  };
}

export async function fetchGroupCount(): Promise<number> {
  const count = await simulateRead("get_group_count");
  return Number(count);
}

export async function fetchGroup(groupId: number): Promise<GroupData> {
  const raw = await simulateRead("get_group", [
    nativeToScVal(BigInt(groupId), { type: "u64" }),
  ]);
  return decodeGroup(raw);
}

export async function fetchAllGroups(): Promise<GroupData[]> {
  const count = await fetchGroupCount();
  if (count === 0) return [];
  const ids = Array.from({ length: count }, (_, idx) => idx + 1);
  return Promise.all(ids.map((id) => fetchGroup(id)));
}

export async function fetchGroupBalances(
  groupId: number
): Promise<MemberBalanceData[]> {
  const raw = await simulateRead("get_group_balances", [
    nativeToScVal(BigInt(groupId), { type: "u64" }),
  ]);
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const r = toRecord(item);
    return {
      member: String(r.member),
      netBalance: BigInt(r.net_balance as bigint | number | string),
    };
  });
}

export async function fetchSettlementPlan(
  groupId: number
): Promise<DebtTransferData[]> {
  const raw = await simulateRead("get_settlement_plan", [
    nativeToScVal(BigInt(groupId), { type: "u64" }),
  ]);
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const r = toRecord(item);
    return {
      debtor: String(r.debtor),
      creditor: String(r.creditor),
      amount: BigInt(r.amount as bigint | number | string),
    };
  });
}

export async function fetchGroupExpenses(
  groupId: number
): Promise<ExpenseData[]> {
  const countRaw = await simulateRead("get_expense_count", [
    nativeToScVal(BigInt(groupId), { type: "u64" }),
  ]);
  const count = Number(countRaw);
  if (count === 0) return [];

  const ids = Array.from({ length: count }, (_, idx) => idx + 1);
  const items = await Promise.all(
    ids.map((expenseId) =>
      simulateRead("get_expense", [
        nativeToScVal(BigInt(groupId), { type: "u64" }),
        nativeToScVal(BigInt(expenseId), { type: "u64" }),
      ])
    )
  );
  return items.map(decodeExpense).reverse();
}

export async function fetchGroupReceipts(
  groupId: number
): Promise<SettlementReceiptData[]> {
  const countRaw = await simulateRead("get_receipt_count", [
    nativeToScVal(BigInt(groupId), { type: "u64" }),
  ]);
  const count = Number(countRaw);
  if (count === 0) return [];

  const ids = Array.from({ length: count }, (_, idx) => idx + 1);
  const items = await Promise.all(
    ids.map((receiptId) =>
      simulateRead("get_receipt", [
        nativeToScVal(BigInt(groupId), { type: "u64" }),
        nativeToScVal(BigInt(receiptId), { type: "u64" }),
      ])
    )
  );
  return items.map(decodeReceipt).reverse();
}

export async function createGroup(
  params: {
    creator: string;
    name: string;
    settlementToken: string;
    initialMembers: string[];
  },
  signTx: (xdr: string) => Promise<string>
): Promise<ContractWriteResult<number>> {
  const args = [
    new Address(params.creator).toScVal(),
    nativeToScVal(params.name, { type: "string" }),
    new Address(params.settlementToken).toScVal(),
    xdr.ScVal.scvVec(
      params.initialMembers.map((m) => new Address(m).toScVal())
    ),
  ];
  return invokeWrite(params.creator, signTx, "create_group", args, (native) =>
    Number(native)
  );
}

export async function addMember(
  params: {
    caller: string;
    groupId: number;
    newMember: string;
  },
  signTx: (xdr: string) => Promise<string>
): Promise<ContractWriteResult<void>> {
  const args = [
    new Address(params.caller).toScVal(),
    nativeToScVal(BigInt(params.groupId), { type: "u64" }),
    new Address(params.newMember).toScVal(),
  ];
  return invokeWrite(params.caller, signTx, "add_member", args, () => undefined);
}

export async function recordEqualExpense(
  params: {
    payer: string;
    groupId: number;
    totalAmount: bigint;
    participants: string[];
    description: string;
  },
  signTx: (xdr: string) => Promise<string>
): Promise<ContractWriteResult<number>> {
  const args = [
    new Address(params.payer).toScVal(),
    nativeToScVal(BigInt(params.groupId), { type: "u64" }),
    nativeToScVal(params.totalAmount, { type: "i128" }),
    xdr.ScVal.scvVec(
      params.participants.map((p) => new Address(p).toScVal())
    ),
    nativeToScVal(params.description, { type: "string" }),
  ];
  return invokeWrite(params.payer, signTx, "record_expense", args, (native) =>
    Number(native)
  );
}

export async function recordCustomExpense(
  params: {
    payer: string;
    groupId: number;
    totalAmount: bigint;
    participants: string[];
    shares: bigint[];
    description: string;
  },
  signTx: (xdr: string) => Promise<string>
): Promise<ContractWriteResult<number>> {
  const args = [
    new Address(params.payer).toScVal(),
    nativeToScVal(BigInt(params.groupId), { type: "u64" }),
    nativeToScVal(params.totalAmount, { type: "i128" }),
    xdr.ScVal.scvVec(
      params.participants.map((p) => new Address(p).toScVal())
    ),
    xdr.ScVal.scvVec(
      params.shares.map((s) => nativeToScVal(s, { type: "i128" }))
    ),
    nativeToScVal(params.description, { type: "string" }),
  ];
  return invokeWrite(
    params.payer,
    signTx,
    "record_custom_expense",
    args,
    (native) => Number(native)
  );
}

export async function settleDirect(
  params: {
    debtor: string;
    groupId: number;
    creditor: string;
    amount: bigint;
  },
  signTx: (xdr: string) => Promise<string>
): Promise<ContractWriteResult<number>> {
  const args = [
    new Address(params.debtor).toScVal(),
    nativeToScVal(BigInt(params.groupId), { type: "u64" }),
    new Address(params.creditor).toScVal(),
    nativeToScVal(params.amount, { type: "i128" }),
  ];
  return invokeWrite(params.debtor, signTx, "settle_direct", args, (native) =>
    Number(native)
  );
}

export async function isExternalRefUsed(externalRef: string): Promise<boolean> {
  const res = await simulateRead("is_external_ref_used", [
    nativeToScVal(externalRef, { type: "string" }),
  ]);
  return Boolean(res);
}

export async function recordSettlementReceipt(
  params: {
    caller: string;
    groupId: number;
    debtor: string;
    creditor: string;
    amount: bigint;
    source: "StellarSwap" | "CircleCctp";
    externalRef: string;
  },
  signTx: (xdr: string) => Promise<string>
): Promise<ContractWriteResult<number>> {
  const args = [
    new Address(params.caller).toScVal(),
    nativeToScVal(BigInt(params.groupId), { type: "u64" }),
    new Address(params.debtor).toScVal(),
    new Address(params.creditor).toScVal(),
    nativeToScVal(params.amount, { type: "i128" }),
    xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(params.source)]),
    nativeToScVal(params.externalRef, { type: "string" }),
  ];
  return invokeWrite(
    params.caller,
    signTx,
    "record_settlement_receipt",
    args,
    (native) => Number(native)
  );
}
