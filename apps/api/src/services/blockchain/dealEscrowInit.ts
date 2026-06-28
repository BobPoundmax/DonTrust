import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Address,
  beginCell,
  Cell,
  contractAddress,
  type Builder,
} from '@ton/core';
import { Currency } from '@dontrust/shared';

const OPCODE_CREATE_DEAL = 821280714;
const OPCODE_CUSTOMER_DEPOSIT = 2098527473;
const OPCODE_EXECUTOR_DEPOSIT = 3094651835;
const OPCODE_RELEASE_FULL = 2687342751;
const OPCODE_RELEASE_PARTIAL = 201724929;
const OPCODE_TRIGGER_AUTO_RELEASE = 3215473235;
const OPCODE_ORACLE_RESOLVE = 3213011896;
const OPCODE_CANCEL_DEAL = 2420393948;
const CURRENCY_TON = 0n;
const CURRENCY_JETTON = 1n;

let dealEscrowCode: Cell | null = null;

function repoRootFromModule(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, '..', '..', '..', '..', '..');
}

function compiledArtifactCandidates(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [
    path.join(here, '..', '..', 'assets', 'EscrowFactory.compiled.json'),
    path.join(repoRootFromModule(), 'packages', 'contracts', 'build', 'EscrowFactory.compiled.json'),
  ];
}

function loadDealEscrowCode(): Cell {
  if (dealEscrowCode) return dealEscrowCode;

  let lastError: unknown;
  for (const compiledPath of compiledArtifactCandidates()) {
    try {
      const raw = readFileSync(compiledPath, 'utf8');
      const parsed = JSON.parse(raw) as { hex: string };
      dealEscrowCode = Cell.fromHex(parsed.hex);
      return dealEscrowCode;
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `DealEscrow compiled artifact not found (tried ${compiledArtifactCandidates().join(', ')}). Run npm run contracts:build.`,
    { cause: lastError },
  );
}

function storeDealEscrowInit(args: {
  dealId: bigint;
  customer: Address;
  executor: Address;
  oracle: Address;
  treasury: Address;
  jettonMaster: Address;
  escrowAmount: bigint;
  depositPercent: bigint;
  deadline: bigint;
  gracePeriod: bigint;
  currency: bigint;
}): (builder: Builder) => void {
  return (builder: Builder) => {
    const b0 = builder;
    b0.storeInt(args.dealId, 257);
    b0.storeAddress(args.customer);
    b0.storeAddress(args.executor);
    const b1 = beginCell();
    b1.storeAddress(args.oracle);
    b1.storeAddress(args.treasury);
    b1.storeAddress(args.jettonMaster);
    const b2 = beginCell();
    b2.storeInt(args.escrowAmount, 257);
    b2.storeInt(args.depositPercent, 257);
    b2.storeInt(args.deadline, 257);
    const b3 = beginCell();
    b3.storeInt(args.gracePeriod, 257);
    b3.storeInt(args.currency, 257);
    b2.storeRef(b3.endCell());
    b1.storeRef(b2.endCell());
    b0.storeRef(b1.endCell());
  };
}

export function dealIdToOnChain(dealId: string): bigint {
  const hash = createHash('sha256').update(dealId).digest();
  return hash.readBigUInt64BE(0);
}

export function currencyToOnChain(currency: Currency): bigint {
  return currency === Currency.USDT ? CURRENCY_JETTON : CURRENCY_TON;
}

export function computeDealEscrowAddress(params: {
  onChainDealId: bigint;
  customerAddress: string;
  executorAddress: string;
  oracleAddress: string;
  treasuryAddress: string;
  jettonMasterAddress: string;
  escrowAmountNano: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
  currency: Currency;
  testnet: boolean;
}): Address {
  const code = loadDealEscrowCode();
  const data = beginCell()
    .storeUint(0, 1)
    .store(
      storeDealEscrowInit({
        dealId: params.onChainDealId,
        customer: Address.parse(params.customerAddress),
        executor: Address.parse(params.executorAddress),
        oracle: Address.parse(params.oracleAddress),
        treasury: Address.parse(params.treasuryAddress),
        jettonMaster: Address.parse(params.jettonMasterAddress),
        escrowAmount: params.escrowAmountNano,
        depositPercent: BigInt(params.depositPercent),
        deadline: BigInt(params.deadlineUnix),
        gracePeriod: BigInt(params.gracePeriodSeconds),
        currency: currencyToOnChain(params.currency),
      }),
    )
    .endCell();
  return contractAddress(0, { code, data });
}

export function buildCreateDealBody(params: {
  onChainDealId: bigint;
  customerAddress: string;
  executorAddress: string;
  escrowAmountNano: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
  currency: Currency;
}): Cell {
  return beginCell()
    .storeUint(OPCODE_CREATE_DEAL, 32)
    .storeUint(params.onChainDealId, 64)
    .storeAddress(Address.parse(params.customerAddress))
    .storeAddress(Address.parse(params.executorAddress))
    .storeCoins(params.escrowAmountNano)
    .storeUint(params.depositPercent, 8)
    .storeUint(params.deadlineUnix, 32)
    .storeUint(params.gracePeriodSeconds, 32)
    .storeUint(currencyToOnChain(params.currency), 8)
    .endCell();
}

export function buildCustomerDepositBody(): Cell {
  return beginCell().storeUint(OPCODE_CUSTOMER_DEPOSIT, 32).endCell();
}

export function buildExecutorDepositBody(): Cell {
  return beginCell().storeUint(OPCODE_EXECUTOR_DEPOSIT, 32).endCell();
}

export function buildReleaseFullBody(): Cell {
  return beginCell().storeUint(OPCODE_RELEASE_FULL, 32).endCell();
}

export function buildReleasePartialBody(executorAmountNano: bigint): Cell {
  return beginCell()
    .storeUint(OPCODE_RELEASE_PARTIAL, 32)
    .storeCoins(executorAmountNano)
    .endCell();
}

export function buildTriggerAutoReleaseBody(): Cell {
  return beginCell().storeUint(OPCODE_TRIGGER_AUTO_RELEASE, 32).endCell();
}

export function buildOracleResolveBody(refundPercent: number): Cell {
  return beginCell()
    .storeUint(OPCODE_ORACLE_RESOLVE, 32)
    .storeUint(refundPercent, 8)
    .endCell();
}

export function buildCancelDealBody(): Cell {
  return beginCell().storeUint(OPCODE_CANCEL_DEAL, 32).endCell();
}

export function formatOnChainAddress(address: Address, testnet: boolean): string {
  return address.toString({ testOnly: testnet, bounceable: true });
}
