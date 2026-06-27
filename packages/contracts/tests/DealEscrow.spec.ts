import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Address, beginCell, toNano } from '@ton/core';
import '@ton/test-utils';
import {
  CreateDeal,
  CURRENCY_JETTON,
  CURRENCY_TON,
  EscrowFactory,
} from '../build/EscrowFactory/EscrowFactory_EscrowFactory';
import {
  CustomerDeposit,
  DealEscrow,
  DeliverResult,
  ExecutorDeposit,
  JettonTransferNotification,
  ReleaseFull,
  TriggerAutoRelease,
} from '../build/EscrowFactory/EscrowFactory_DealEscrow';

const GRACE = 7n * 86400n;

describe('DealEscrow TON flow', () => {
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let treasury: SandboxContract<TreasuryContract>;
  let oracle: SandboxContract<TreasuryContract>;
  let customer: SandboxContract<TreasuryContract>;
  let executor: SandboxContract<TreasuryContract>;
  let factory: SandboxContract<EscrowFactory>;
  let deal: SandboxContract<DealEscrow>;
  let jettonMaster: Address;

  const escrowAmount = toNano('10');
  const dealId = 42n;

  beforeEach(async () => {
    blockchain = await Blockchain.create();
    deployer = await blockchain.treasury('deployer');
    treasury = await blockchain.treasury('treasury');
    oracle = await blockchain.treasury('oracle');
    customer = await blockchain.treasury('customer');
    executor = await blockchain.treasury('executor');
    jettonMaster = (await blockchain.treasury('jetton')).address;

    factory = blockchain.openContract(
      await EscrowFactory.fromInit(treasury.address, oracle.address, jettonMaster, GRACE),
    );

    await factory.send(deployer.getSender(), { value: toNano('0.1') }, null);

    deal = blockchain.openContract(
      await DealEscrow.fromInit(
        dealId,
        customer.address,
        executor.address,
        oracle.address,
        treasury.address,
        jettonMaster,
        escrowAmount,
        1n,
        BigInt(Math.floor(Date.now() / 1000) - 3600),
        GRACE,
        CURRENCY_TON,
      ),
    );

    await factory.send(
      deployer.getSender(),
      {
        value: toNano('0.2'),
      },
      {
        $$type: 'CreateDeal',
        dealId,
        customer: customer.address,
        executor: executor.address,
        escrowAmount,
        depositPercent: 1n,
        deadline: BigInt(Math.floor(Date.now() / 1000) - 3600),
        gracePeriod: GRACE,
        currency: CURRENCY_TON,
      } satisfies CreateDeal,
    );
  });

  it('deploys deal via factory and completes happy path', async () => {
    const custDep = await deal.send(
      customer.getSender(),
      { value: escrowAmount + toNano('0.05') },
      { $$type: 'CustomerDeposit' } satisfies CustomerDeposit,
    );
    expect(custDep.transactions).toHaveTransaction({ from: customer.address, success: true });

    const execDep = await deal.send(
      executor.getSender(),
      { value: toNano('0.2') },
      { $$type: 'ExecutorDeposit' } satisfies ExecutorDeposit,
    );
    expect(execDep.transactions).toHaveTransaction({ from: executor.address, success: true });
    expect(execDep.transactions).toHaveTransaction({ to: treasury.address, success: true });

    await deal.send(
      executor.getSender(),
      { value: toNano('0.05') },
      { $$type: 'DeliverResult' } satisfies DeliverResult,
    );

    const release = await deal.send(
      customer.getSender(),
      { value: toNano('0.05') },
      { $$type: 'ReleaseFull' } satisfies ReleaseFull,
    );
    expect(release.transactions).toHaveTransaction({ to: executor.address, success: true });
  });

  it('auto-releases to executor after grace when oracle triggers', async () => {
    await deal.send(
      customer.getSender(),
      { value: escrowAmount + toNano('0.05') },
      { $$type: 'CustomerDeposit' } satisfies CustomerDeposit,
    );
    await deal.send(
      executor.getSender(),
      { value: toNano('0.2') },
      { $$type: 'ExecutorDeposit' } satisfies ExecutorDeposit,
    );
    await deal.send(
      executor.getSender(),
      { value: toNano('0.05') },
      { $$type: 'DeliverResult' } satisfies DeliverResult,
    );

    blockchain.now = Math.floor(Date.now() / 1000) + Number(GRACE) + 10;

    const auto = await deal.send(
      oracle.getSender(),
      { value: toNano('0.05') },
      { $$type: 'TriggerAutoRelease' } satisfies TriggerAutoRelease,
    );
    expect(auto.transactions).toHaveTransaction({ to: executor.address, success: true });
  });
});

describe('DealEscrow USDT jetton flow', () => {
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let treasury: SandboxContract<TreasuryContract>;
  let oracle: SandboxContract<TreasuryContract>;
  let customer: SandboxContract<TreasuryContract>;
  let executor: SandboxContract<TreasuryContract>;
  let jettonWallet: SandboxContract<TreasuryContract>;
  let factory: SandboxContract<EscrowFactory>;
  let deal: SandboxContract<DealEscrow>;
  let jettonMaster: Address;

  const escrowAmount = 1_000_000n;
  const dealId = 84n;

  beforeEach(async () => {
    blockchain = await Blockchain.create();
    deployer = await blockchain.treasury('deployer');
    treasury = await blockchain.treasury('treasury');
    oracle = await blockchain.treasury('oracle');
    customer = await blockchain.treasury('customer');
    executor = await blockchain.treasury('executor');
    jettonWallet = await blockchain.treasury('jettonWallet');
    jettonMaster = (await blockchain.treasury('jetton')).address;

    factory = blockchain.openContract(
      await EscrowFactory.fromInit(treasury.address, oracle.address, jettonMaster, GRACE),
    );
    await factory.send(deployer.getSender(), { value: toNano('0.1') }, null);

    deal = blockchain.openContract(
      await DealEscrow.fromInit(
        dealId,
        customer.address,
        executor.address,
        oracle.address,
        treasury.address,
        jettonMaster,
        escrowAmount,
        1n,
        BigInt(Math.floor(Date.now() / 1000) + 86400),
        GRACE,
        CURRENCY_JETTON,
      ),
    );

    await factory.send(
      deployer.getSender(),
      { value: toNano('0.2') },
      {
        $$type: 'CreateDeal',
        dealId,
        customer: customer.address,
        executor: executor.address,
        escrowAmount,
        depositPercent: 1n,
        deadline: BigInt(Math.floor(Date.now() / 1000) + 86400),
        gracePeriod: GRACE,
        currency: CURRENCY_JETTON,
      } satisfies CreateDeal,
    );
  });

  it('accepts customer jetton deposit notification', async () => {
    const deposit = await deal.send(
      jettonWallet.getSender(),
      { value: toNano('0.05') },
      {
        $$type: 'JettonTransferNotification',
        queryId: 0n,
        amount: escrowAmount,
        sender: customer.address,
        forwardPayload: beginCell().endCell().asSlice(),
      } satisfies JettonTransferNotification,
    );

    expect(deposit.transactions).toHaveTransaction({ from: jettonWallet.address, success: true });
  });
});
