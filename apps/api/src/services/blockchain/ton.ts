import { Address } from '@ton/core';
import { config } from '../../config.js';
import { pollDealEscrowState, STATUS_COMPLETED } from './contractState.js';
import {
  buildCancelDealBody,
  buildCreateDealBody,
  buildOracleResolveBody,
  buildReleasePartialBody,
  buildTriggerAutoReleaseBody,
  computeDealEscrowAddress,
  formatOnChainAddress,
} from './dealEscrowInit.js';
import { getPlatformWalletAddress, sendOracleMessage } from './tonWallet.js';
import type { DeployEscrowParams, EscrowBackend, EscrowDealRef, EscrowTxRef } from './types.js';

export class TonEscrowBackend implements EscrowBackend {
  readonly mode = 'ton' as const;
  private readonly testnet = config.tonNetwork === 'testnet';

  private requireAddress(deal: EscrowDealRef): string {
    if (!deal.escrowContractAddress) {
      throw new Error('Escrow contract address is missing');
    }
    return deal.escrowContractAddress;
  }

  async deployEscrow(params: DeployEscrowParams): Promise<{ address: string; txRef: EscrowTxRef }> {
    if (!config.escrowFactoryAddress) {
      throw new Error('ESCROW_FACTORY_ADDRESS is not configured');
    }

    const platformAddress = await getPlatformWalletAddress();

    const dealAddress = computeDealEscrowAddress({
      onChainDealId: params.onChainDealId,
      customerAddress: params.customerAddress,
      executorAddress: params.executorAddress,
      oracleAddress: platformAddress,
      treasuryAddress: platformAddress,
      jettonMasterAddress: config.usdtJettonMaster,
      escrowAmountNano: params.escrowAmountNano,
      depositPercent: params.depositPercent,
      deadlineUnix: params.deadlineUnix,
      gracePeriodSeconds: params.gracePeriodSeconds,
      currency: params.currency,
      testnet: this.testnet,
    });

    const body = buildCreateDealBody({
      onChainDealId: params.onChainDealId,
      customerAddress: params.customerAddress,
      executorAddress: params.executorAddress,
      escrowAmountNano: params.escrowAmountNano,
      depositPercent: params.depositPercent,
      deadlineUnix: params.deadlineUnix,
      gracePeriodSeconds: params.gracePeriodSeconds,
      currency: params.currency,
    });

    const txHash = await sendOracleMessage({
      to: Address.parse(config.escrowFactoryAddress),
      body,
      valueTon: '0.15',
    });

    return {
      address: formatOnChainAddress(dealAddress, this.testnet),
      txRef: { txHash, onChain: true },
    };
  }

  async verifyCustomerDeposit(deal: EscrowDealRef): Promise<boolean> {
    const address = this.requireAddress(deal);
    const state = await pollDealEscrowState(address, (s) => s.customerDeposited);
    return Boolean(state?.customerDeposited);
  }

  async verifyExecutorDeposit(deal: EscrowDealRef): Promise<boolean> {
    const address = this.requireAddress(deal);
    const state = await pollDealEscrowState(address, (s) => s.executorDeposited);
    return Boolean(state?.executorDeposited);
  }

  async verifyReleaseComplete(deal: EscrowDealRef): Promise<boolean> {
    const address = this.requireAddress(deal);
    const state = await pollDealEscrowState(address, (s) => s.status === STATUS_COMPLETED);
    return Boolean(state && state.status === STATUS_COMPLETED);
  }

  async releasePartial(
    deal: EscrowDealRef,
    executorAmountNano: bigint,
  ): Promise<EscrowTxRef | null> {
    const txHash = await sendOracleMessage({
      to: Address.parse(this.requireAddress(deal)),
      body: buildReleasePartialBody(executorAmountNano),
    });
    return { txHash, onChain: true };
  }

  async triggerAutoRelease(deal: EscrowDealRef): Promise<EscrowTxRef | null> {
    const txHash = await sendOracleMessage({
      to: Address.parse(this.requireAddress(deal)),
      body: buildTriggerAutoReleaseBody(),
    });
    return { txHash, onChain: true };
  }

  async resolveDispute(deal: EscrowDealRef, refundPercent: number): Promise<EscrowTxRef | null> {
    const txHash = await sendOracleMessage({
      to: Address.parse(this.requireAddress(deal)),
      body: buildOracleResolveBody(refundPercent),
    });
    return { txHash, onChain: true };
  }

  async cancelDeal(deal: EscrowDealRef): Promise<EscrowTxRef | null> {
    const txHash = await sendOracleMessage({
      to: Address.parse(this.requireAddress(deal)),
      body: buildCancelDealBody(),
    });
    return { txHash, onChain: true };
  }
}
