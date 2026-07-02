import { Address } from '@ton/core';
import { config } from '../../config.js';
import {
  fetchVaultDealState,
  pollVaultDealState,
  resolveEscrowVaultAddress,
  resolveOnChainDealId,
  VAULT_DEPOSIT_CONFIRM_POLL_MS,
  VAULT_STATUS_ACTIVE,
  VAULT_STATUS_CANCELLED,
  VAULT_STATUS_COMPLETED,
  VAULT_STATUS_OPEN,
} from './vaultState.js';
import {
  buildCancelOpenDealBody,
  buildMarkDeliveredBody,
  buildResolveBody,
  buildSetDisputedBody,
} from './vaultMessages.js';
import { getPlatformWalletAddress, sendOracleMessage } from './tonWallet.js';
import type { DeployEscrowParams, EscrowBackend, EscrowDealRef, EscrowTxRef } from './types.js';

export class TonEscrowBackend implements EscrowBackend {
  readonly mode = 'ton' as const;

  private requireVaultAddress(): string {
    const address = resolveEscrowVaultAddress();
    if (!address) {
      throw new Error('ESCROW_VAULT_ADDRESS is not configured');
    }
    return address;
  }

  private requireOnChainDealId(deal: EscrowDealRef): bigint {
    return resolveOnChainDealId(deal);
  }

  async deployEscrow(params: DeployEscrowParams): Promise<{ address: string; txRef: EscrowTxRef }> {
    const vaultAddress = this.requireVaultAddress();
    // No on-chain tx here — OpenDeal is sent later by the customer via TonConnect.
    return {
      address: vaultAddress,
      txRef: { txHash: `db-link:${params.onChainDealId.toString()}`, onChain: false },
    };
  }

  async verifyCustomerDeposit(deal: EscrowDealRef): Promise<boolean> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const state = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.status === VAULT_STATUS_OPEN && s.balance > 0n,
      VAULT_DEPOSIT_CONFIRM_POLL_MS,
    );
    return Boolean(state);
  }

  async verifyExecutorDeposit(deal: EscrowDealRef): Promise<boolean> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const state = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.feePaid && s.status === VAULT_STATUS_ACTIVE,
      VAULT_DEPOSIT_CONFIRM_POLL_MS,
    );
    return Boolean(state);
  }

  async verifyReleaseComplete(deal: EscrowDealRef): Promise<boolean> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const state = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.status === VAULT_STATUS_COMPLETED || s.balance === 0n,
    );
    return Boolean(state);
  }

  async verifyPartialPayment(deal: EscrowDealRef, paidAtLeast: bigint): Promise<boolean> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const state = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.escrowAmount >= s.balance && s.escrowAmount - s.balance >= paidAtLeast,
    );
    return Boolean(state);
  }

  async resolveDispute(deal: EscrowDealRef, refundPercent: number): Promise<EscrowTxRef | null> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const txHash = await sendOracleMessage({
      to: Address.parse(vaultAddress),
      body: buildResolveBody(onChainDealId, refundPercent),
    });
    const settled = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.status === VAULT_STATUS_COMPLETED || s.balance === 0n,
      120_000,
    );
    if (!settled) {
      console.warn('[blockchain] vault Resolve sent but settlement not confirmed', deal.id);
    }
    return { txHash, onChain: true };
  }

  async cancelDeal(deal: EscrowDealRef): Promise<EscrowTxRef | null> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const state = await fetchVaultDealState(vaultAddress, onChainDealId);
    if (!state || state.status !== VAULT_STATUS_OPEN || state.balance <= 0n) {
      return null;
    }
    const txHash = await sendOracleMessage({
      to: Address.parse(vaultAddress),
      body: buildCancelOpenDealBody(onChainDealId),
    });
    const cancelled = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.status === VAULT_STATUS_CANCELLED || s.balance === 0n,
      120_000,
    );
    if (!cancelled) {
      console.warn('[blockchain] vault CancelOpenDeal sent but cancellation not confirmed', deal.id);
    }
    return { txHash, onChain: true };
  }

  async markDelivered(deal: EscrowDealRef): Promise<EscrowTxRef | null> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const txHash = await sendOracleMessage({
      to: Address.parse(vaultAddress),
      body: buildMarkDeliveredBody(onChainDealId),
    });
    const mirrored = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.resultDelivered,
      120_000,
    );
    if (!mirrored) {
      throw new Error('Vault MarkDelivered was not confirmed');
    }
    return { txHash, onChain: true };
  }

  async setDisputed(deal: EscrowDealRef): Promise<EscrowTxRef | null> {
    const vaultAddress = deal.escrowContractAddress ?? this.requireVaultAddress();
    const onChainDealId = this.requireOnChainDealId(deal);
    const txHash = await sendOracleMessage({
      to: Address.parse(vaultAddress),
      body: buildSetDisputedBody(onChainDealId),
    });
    const mirrored = await pollVaultDealState(
      vaultAddress,
      onChainDealId,
      (s) => s.disputed,
      120_000,
    );
    if (!mirrored) {
      throw new Error('Vault SetDisputed was not confirmed');
    }
    return { txHash, onChain: true };
  }
}

export async function getConfiguredVaultAddress(): Promise<string> {
  const address = resolveEscrowVaultAddress();
  if (!address) {
    throw new Error('ESCROW_VAULT_ADDRESS is not configured');
  }
  await getPlatformWalletAddress();
  return address;
}
