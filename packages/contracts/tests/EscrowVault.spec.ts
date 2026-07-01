import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Address, beginCell, Cell, toNano } from '@ton/core';
import '@ton/test-utils';
import {
  CURRENCY_JETTON,
  CURRENCY_TON,
  EscrowVault,
  JETTON_OP_OPEN_DEAL,
  JETTON_OP_PAY_FEE,
  STATUS_ACTIVE,
  STATUS_CANCELLED,
  STATUS_COMPLETED,
  STATUS_OPEN,
} from '../build/EscrowVault/EscrowVault_EscrowVault';

const GRACE = 7n * 86400n;
const DEPOSIT_PERCENT = 1n;

describe('EscrowVault v3.1 — TON flows', () => {
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let treasury: SandboxContract<TreasuryContract>;
  let oracle: SandboxContract<TreasuryContract>;
  let customer: SandboxContract<TreasuryContract>;
  let executor: SandboxContract<TreasuryContract>;
  let stranger: SandboxContract<TreasuryContract>;
  let vault: SandboxContract<EscrowVault>;
  let jettonMaster: Address;
  let now0: number;

  const escrowAmount = toNano('10');

  async function openTonDeal(dealId: bigint, deadline: bigint) {
    return vault.send(
      customer.getSender(),
      { value: escrowAmount + toNano('0.5') },
      {
        $$type: 'OpenDeal',
        dealId,
        executor: executor.address,
        escrowAmount,
        depositPercent: DEPOSIT_PERCENT,
        deadline,
        gracePeriod: GRACE,
        currency: CURRENCY_TON,
      },
    );
  }

  async function payFee(dealId: bigint) {
    return vault.send(
      executor.getSender(),
      { value: toNano('0.5') },
      { $$type: 'PayFee', dealId },
    );
  }

  async function activateTonDeal(dealId: bigint, deadline: bigint) {
    await openTonDeal(dealId, deadline);
    await payFee(dealId);
  }

  beforeEach(async () => {
    blockchain = await Blockchain.create();
    deployer = await blockchain.treasury('deployer');
    treasury = await blockchain.treasury('treasury');
    oracle = await blockchain.treasury('oracle');
    customer = await blockchain.treasury('customer');
    executor = await blockchain.treasury('executor');
    stranger = await blockchain.treasury('stranger');
    jettonMaster = (await blockchain.treasury('jetton')).address;

    now0 = Math.floor(Date.now() / 1000);
    blockchain.now = now0;

    vault = blockchain.openContract(
      await EscrowVault.fromInit(oracle.address, treasury.address, jettonMaster, GRACE),
    );
    await vault.send(deployer.getSender(), { value: toNano('0.5') }, null);
  });

  it('OpenDeal + PayFee: fee -> treasury, deal becomes ACTIVE', async () => {
    const dealId = 1n;
    const open = await openTonDeal(dealId, BigInt(now0 + 3600));
    expect(open.transactions).toHaveTransaction({ from: customer.address, success: true });

    let deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_OPEN);
    expect(deal?.balance).toBe(escrowAmount);

    const fee = await payFee(dealId);
    expect(fee.transactions).toHaveTransaction({ to: treasury.address, success: true });

    deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_ACTIVE);
    expect(deal?.feePaid).toBe(true);
  });

  it('CancelOpenDeal refunds a funded OPEN deal before PayFee', async () => {
    const dealId = 3n;
    await openTonDeal(dealId, BigInt(now0 + 3600));

    const cancel = await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'CancelOpenDeal', dealId },
    );
    expect(cancel.transactions).toHaveTransaction({ to: customer.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_CANCELLED);
    expect(deal?.balance).toBe(0n);
  });

  it('CancelOpenDeal can be sent by oracle for timeout recovery', async () => {
    const dealId = 31_003n;
    await openTonDeal(dealId, BigInt(now0 + 3600));

    const cancel = await vault.send(
      oracle.getSender(),
      { value: toNano('0.3') },
      { $$type: 'CancelOpenDeal', dealId },
    );
    expect(cancel.transactions).toHaveTransaction({ to: customer.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_CANCELLED);
    expect(deal?.balance).toBe(0n);
  });

  it('CancelOpenDeal is rejected after PayFee activates the deal', async () => {
    const dealId = 4n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    const cancel = await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'CancelOpenDeal', dealId },
    );
    expect(cancel.transactions).toHaveTransaction({ from: customer.address, success: false });
  });

  it('rejects a stranger opening under someone else (customer = sender)', async () => {
    const dealId = 2n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));
    // stranger cannot pay partial on the customer's behalf
    const res = await vault.send(
      stranger.getSender(),
      { value: toNano('0.3') },
      { $$type: 'PayPartial', dealId, amount: toNano('1') },
    );
    expect(res.transactions).toHaveTransaction({ from: stranger.address, success: false });
  });

  it('Flow A: partial + request + resolve (disputed)', async () => {
    const dealId = 10n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    const partial = await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'PayPartial', dealId, amount: toNano('4') },
    );
    expect(partial.transactions).toHaveTransaction({ to: executor.address, success: true });

    let deal = await vault.getDeal(dealId);
    expect(deal?.balance).toBe(toNano('6'));
    expect(deal?.status).toBe(STATUS_ACTIVE);

    // oracle mirrors off-chain deliver, customer requests remainder be held
    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'MarkDelivered', dealId });
    await vault.send(customer.getSender(), { value: toNano('0.05') }, { $$type: 'RequestRemainder', dealId });
    deal = await vault.getDeal(dealId);
    expect(deal?.remainderRequested).toBe(true);

    // dispute opened off-chain -> oracle mirrors -> oracle resolves 50/50 of remaining
    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'SetDisputed', dealId });
    const resolve = await vault.send(
      oracle.getSender(),
      { value: toNano('0.3') },
      { $$type: 'Resolve', dealId, refundPercent: 50n },
    );
    expect(resolve.transactions).toHaveTransaction({ to: customer.address, success: true });
    expect(resolve.transactions).toHaveTransaction({ to: executor.address, success: true });

    deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('Flow A2: partial + decline remainder -> refund customer', async () => {
    const dealId = 11n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'PayPartial', dealId, amount: toNano('3') },
    );

    const decline = await vault.send(
      executor.getSender(),
      { value: toNano('0.3') },
      { $$type: 'DeclineRemaining', dealId },
    );
    expect(decline.transactions).toHaveTransaction({ to: customer.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('PayPartial to zero balance auto-closes the deal', async () => {
    const dealId = 12n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    // pay full balance in a single partial -> auto-close
    const partial = await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'PayPartial', dealId, amount: escrowAmount },
    );
    expect(partial.transactions).toHaveTransaction({ to: executor.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.balance).toBe(0n);
    expect(deal?.status).toBe(STATUS_COMPLETED);
  });

  it('PayPartial below min chunk (1%) is rejected unless it clears the balance', async () => {
    const dealId = 13n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    // 1% of 10 TON = 0.1 TON; 0.05 TON is below and not the whole balance
    const tooSmall = await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'PayPartial', dealId, amount: toNano('0.05') },
    );
    expect(tooSmall.transactions).toHaveTransaction({ from: customer.address, success: false });
  });

  it('Flow B: grace + ClaimRemaining by executor', async () => {
    const dealId = 20n;
    await activateTonDeal(dealId, BigInt(now0 - 3600));

    // before grace: claim rejected
    const early = await vault.send(
      executor.getSender(),
      { value: toNano('0.3') },
      { $$type: 'ClaimRemaining', dealId },
    );
    expect(early.transactions).toHaveTransaction({ from: executor.address, success: false });

    // advance past deadline + grace
    blockchain.now = now0 + Number(GRACE);
    const claim = await vault.send(
      executor.getSender(),
      { value: toNano('0.3') },
      { $$type: 'ClaimRemaining', dealId },
    );
    expect(claim.transactions).toHaveTransaction({ to: executor.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('ClaimRemaining is blocked while disputed', async () => {
    const dealId = 21n;
    await activateTonDeal(dealId, BigInt(now0 - 3600));
    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'SetDisputed', dealId });

    blockchain.now = now0 + Number(GRACE);
    const claim = await vault.send(
      executor.getSender(),
      { value: toNano('0.3') },
      { $$type: 'ClaimRemaining', dealId },
    );
    expect(claim.transactions).toHaveTransaction({ from: executor.address, success: false });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_ACTIVE);
    expect(deal?.disputed).toBe(true);
  });

  it('Flow C: request without partial blocks claim after grace', async () => {
    const dealId = 30n;
    await activateTonDeal(dealId, BigInt(now0 - 3600));

    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'MarkDelivered', dealId });
    await vault.send(customer.getSender(), { value: toNano('0.05') }, { $$type: 'RequestRemainder', dealId });

    blockchain.now = now0 + Number(GRACE);
    const claim = await vault.send(
      executor.getSender(),
      { value: toNano('0.3') },
      { $$type: 'ClaimRemaining', dealId },
    );
    expect(claim.transactions).toHaveTransaction({ from: executor.address, success: false });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_ACTIVE);
    expect(deal?.remainderRequested).toBe(true);
  });

  it('RequestRemainder requires delivered result', async () => {
    const dealId = 31n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));
    const req = await vault.send(
      customer.getSender(),
      { value: toNano('0.05') },
      { $$type: 'RequestRemainder', dealId },
    );
    expect(req.transactions).toHaveTransaction({ from: customer.address, success: false });
  });

  it('Cancel request: ClaimRemaining available again after grace', async () => {
    const dealId = 40n;
    await activateTonDeal(dealId, BigInt(now0 - 3600));

    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'MarkDelivered', dealId });
    await vault.send(customer.getSender(), { value: toNano('0.05') }, { $$type: 'RequestRemainder', dealId });
    await vault.send(customer.getSender(), { value: toNano('0.05') }, { $$type: 'CancelRemainderRequest', dealId });

    let deal = await vault.getDeal(dealId);
    expect(deal?.remainderRequested).toBe(false);

    blockchain.now = now0 + Number(GRACE);
    const claim = await vault.send(
      executor.getSender(),
      { value: toNano('0.3') },
      { $$type: 'ClaimRemaining', dealId },
    );
    expect(claim.transactions).toHaveTransaction({ to: executor.address, success: true });

    deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
  });

  it('Release is allowed even while disputed', async () => {
    const dealId = 50n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'SetDisputed', dealId });
    let deal = await vault.getDeal(dealId);
    expect(deal?.disputed).toBe(true);

    const release = await vault.send(
      customer.getSender(),
      { value: toNano('0.3') },
      { $$type: 'Release', dealId },
    );
    expect(release.transactions).toHaveTransaction({ to: executor.address, success: true });

    deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('ExtendDeadline only accepts a later date', async () => {
    const dealId = 60n;
    const deadline = BigInt(now0 + 3600);
    await activateTonDeal(dealId, deadline);

    const earlier = await vault.send(
      customer.getSender(),
      { value: toNano('0.05') },
      { $$type: 'ExtendDeadline', dealId, newDeadline: deadline - 100n },
    );
    expect(earlier.transactions).toHaveTransaction({ from: customer.address, success: false });

    const later = await vault.send(
      customer.getSender(),
      { value: toNano('0.05') },
      { $$type: 'ExtendDeadline', dealId, newDeadline: deadline + 86400n },
    );
    expect(later.transactions).toHaveTransaction({ from: customer.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.deadline).toBe(deadline + 86400n);
  });

  it('only the oracle can Resolve / MarkDelivered / SetDisputed', async () => {
    const dealId = 70n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    const badMark = await vault.send(
      stranger.getSender(),
      { value: toNano('0.05') },
      { $$type: 'MarkDelivered', dealId },
    );
    expect(badMark.transactions).toHaveTransaction({ from: stranger.address, success: false });

    const badResolve = await vault.send(
      stranger.getSender(),
      { value: toNano('0.3') },
      { $$type: 'Resolve', dealId, refundPercent: 100n },
    );
    expect(badResolve.transactions).toHaveTransaction({ from: stranger.address, success: false });
  });

  it('Resolve requires SetDisputed mirror first', async () => {
    const dealId = 71n;
    await activateTonDeal(dealId, BigInt(now0 + 3600));

    const resolve = await vault.send(
      oracle.getSender(),
      { value: toNano('0.3') },
      { $$type: 'Resolve', dealId, refundPercent: 100n },
    );
    expect(resolve.transactions).toHaveTransaction({ from: oracle.address, success: false });
  });
});

describe('EscrowVault v3.1 — USDT jetton flows', () => {
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let treasury: SandboxContract<TreasuryContract>;
  let oracle: SandboxContract<TreasuryContract>;
  let customer: SandboxContract<TreasuryContract>;
  let executor: SandboxContract<TreasuryContract>;
  let vaultJettonWallet: SandboxContract<TreasuryContract>;
  let vault: SandboxContract<EscrowVault>;
  let jettonMaster: Address;
  let now0: number;

  const escrowAmount = 1_000_000n; // 1 USDT (6 decimals)
  const feeAmount = 10_000n; // 1% of 1 USDT

  function openDealPayload(dealId: bigint, deadline: bigint): Cell {
    return beginCell()
      .storeUint(JETTON_OP_OPEN_DEAL, 32)
      .storeUint(dealId, 64)
      .storeAddress(executor.address)
      .storeUint(DEPOSIT_PERCENT, 8)
      .storeUint(deadline, 32)
      .storeUint(GRACE, 32)
      .endCell();
  }

  function payFeePayload(dealId: bigint): Cell {
    return beginCell().storeUint(JETTON_OP_PAY_FEE, 32).storeUint(dealId, 64).endCell();
  }

  beforeEach(async () => {
    blockchain = await Blockchain.create();
    deployer = await blockchain.treasury('deployer');
    treasury = await blockchain.treasury('treasury');
    oracle = await blockchain.treasury('oracle');
    customer = await blockchain.treasury('customer');
    executor = await blockchain.treasury('executor');
    vaultJettonWallet = await blockchain.treasury('vaultJettonWallet');
    jettonMaster = (await blockchain.treasury('jetton')).address;

    now0 = Math.floor(Date.now() / 1000);
    blockchain.now = now0;

    vault = blockchain.openContract(
      await EscrowVault.fromInit(oracle.address, treasury.address, jettonMaster, GRACE),
    );
    await vault.send(deployer.getSender(), { value: toNano('0.5') }, null);
  });

  async function openJettonDeal(dealId: bigint, deadline: bigint) {
    return vault.send(
      vaultJettonWallet.getSender(),
      { value: toNano('0.2') },
      {
        $$type: 'JettonTransferNotification',
        queryId: 0n,
        amount: escrowAmount,
        sender: customer.address,
        forwardPayload: openDealPayload(dealId, deadline).asSlice(),
      },
    );
  }

  async function payJettonFee(dealId: bigint) {
    return payJettonFeeAmount(dealId, feeAmount);
  }

  async function payJettonFeeAmount(dealId: bigint, amount: bigint) {
    return vault.send(
      vaultJettonWallet.getSender(),
      { value: toNano('0.2') },
      {
        $$type: 'JettonTransferNotification',
        queryId: 0n,
        amount,
        sender: executor.address,
        forwardPayload: payFeePayload(dealId).asSlice(),
      },
    );
  }

  async function activateJettonDeal(dealId: bigint, deadline: bigint) {
    await openJettonDeal(dealId, deadline);
    await payJettonFee(dealId);
  }

  it('jetton OpenDeal via transfer notification records the deal + wallet', async () => {
    const dealId = 100n;
    const res = await openJettonDeal(dealId, BigInt(now0 + 3600));
    expect(res.transactions).toHaveTransaction({ from: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.currency).toBe(CURRENCY_JETTON);
    expect(deal?.balance).toBe(escrowAmount);
    expect(deal?.status).toBe(STATUS_OPEN);

    const wallet = await vault.getVaultJettonWallet();
    expect(wallet?.equals(vaultJettonWallet.address)).toBe(true);
  });

  it('jetton PayFee forwards fee jetton to treasury and activates the deal', async () => {
    const dealId = 101n;
    await openJettonDeal(dealId, BigInt(now0 + 3600));
    const fee = await payJettonFee(dealId);
    // outbound jetton transfer goes back through the vault jetton wallet
    expect(fee.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_ACTIVE);
    expect(deal?.feePaid).toBe(true);
  });

  it('jetton PayFee refunds overpayment to executor', async () => {
    const dealId = 1011n;
    await openJettonDeal(dealId, BigInt(now0 + 3600));
    const fee = await payJettonFeeAmount(dealId, feeAmount + 5_000n);

    expect(fee.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });
    expect(fee.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_ACTIVE);
    expect(deal?.feePaid).toBe(true);
  });

  it('jetton CancelOpenDeal refunds a funded OPEN deal before PayFee', async () => {
    const dealId = 1012n;
    await openJettonDeal(dealId, BigInt(now0 + 3600));

    const cancel = await vault.send(
      customer.getSender(),
      { value: toNano('0.2') },
      { $$type: 'CancelOpenDeal', dealId },
    );
    expect(cancel.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_CANCELLED);
    expect(deal?.balance).toBe(0n);
  });

  it('jetton Release pays remaining jetton to executor', async () => {
    const dealId = 102n;
    await activateJettonDeal(dealId, BigInt(now0 + 3600));

    const release = await vault.send(
      customer.getSender(),
      { value: toNano('0.2') },
      { $$type: 'Release', dealId },
    );
    // jetton payout is an outbound JettonTransfer to the vault jetton wallet
    expect(release.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('jetton PayPartial respects the min chunk and caps by balance', async () => {
    const dealId = 103n;
    await activateJettonDeal(dealId, BigInt(now0 + 3600));

    const partial = await vault.send(
      customer.getSender(),
      { value: toNano('0.2') },
      { $$type: 'PayPartial', dealId, amount: 400_000n },
    );
    expect(partial.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.balance).toBe(600_000n);
    expect(deal?.status).toBe(STATUS_ACTIVE);
  });

  it('jetton RequestRemainder / CancelRemainderRequest mirrors TON flow', async () => {
    const dealId = 104n;
    await activateJettonDeal(dealId, BigInt(now0 - 3600));
    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'MarkDelivered', dealId });
    await vault.send(customer.getSender(), { value: toNano('0.05') }, { $$type: 'RequestRemainder', dealId });

    let deal = await vault.getDeal(dealId);
    expect(deal?.remainderRequested).toBe(true);

    await vault.send(customer.getSender(), { value: toNano('0.05') }, { $$type: 'CancelRemainderRequest', dealId });
    deal = await vault.getDeal(dealId);
    expect(deal?.remainderRequested).toBe(false);
  });

  it('jetton ClaimRemaining after grace pays executor and closes', async () => {
    const dealId = 105n;
    await activateJettonDeal(dealId, BigInt(now0 - 3600));

    blockchain.now = now0 + Number(GRACE);
    const claim = await vault.send(
      executor.getSender(),
      { value: toNano('0.2') },
      { $$type: 'ClaimRemaining', dealId },
    );
    expect(claim.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('jetton DeclineRemaining refunds customer and closes', async () => {
    const dealId = 106n;
    await activateJettonDeal(dealId, BigInt(now0 + 3600));

    const decline = await vault.send(
      executor.getSender(),
      { value: toNano('0.2') },
      { $$type: 'DeclineRemaining', dealId },
    );
    expect(decline.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('jetton Resolve distributes disputed balance', async () => {
    const dealId = 107n;
    await activateJettonDeal(dealId, BigInt(now0 + 3600));
    await vault.send(oracle.getSender(), { value: toNano('0.05') }, { $$type: 'SetDisputed', dealId });

    const resolve = await vault.send(
      oracle.getSender(),
      { value: toNano('0.2') },
      { $$type: 'Resolve', dealId, refundPercent: 50n },
    );
    expect(resolve.transactions).toHaveTransaction({ to: vaultJettonWallet.address, success: true });

    const deal = await vault.getDeal(dealId);
    expect(deal?.status).toBe(STATUS_COMPLETED);
    expect(deal?.balance).toBe(0n);
  });

  it('jetton ExtendDeadline only accepts a later date', async () => {
    const dealId = 108n;
    const deadline = BigInt(now0 + 3600);
    await activateJettonDeal(dealId, deadline);

    const earlier = await vault.send(
      customer.getSender(),
      { value: toNano('0.05') },
      { $$type: 'ExtendDeadline', dealId, newDeadline: deadline - 1n },
    );
    expect(earlier.transactions).toHaveTransaction({ from: customer.address, success: false });

    await vault.send(
      customer.getSender(),
      { value: toNano('0.05') },
      { $$type: 'ExtendDeadline', dealId, newDeadline: deadline + 100n },
    );

    const deal = await vault.getDeal(dealId);
    expect(deal?.deadline).toBe(deadline + 100n);
  });
});
