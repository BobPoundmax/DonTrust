import type { Currency } from '@dontrust/shared';

export interface EscrowTxRef {
  txHash: string;
  onChain: boolean;
}

export interface DeployEscrowParams {
  dealId: string;
  onChainDealId: bigint;
  customerAddress: string;
  executorAddress: string;
  escrowAmountNano: bigint;
  depositPercent: number;
  deadlineUnix: number;
  gracePeriodSeconds: number;
  currency: Currency;
}

export interface EscrowDealRef {
  escrowContractAddress: string | null;
}

export interface EscrowBackend {
  readonly mode: 'mock' | 'ton';
  deployEscrow(params: DeployEscrowParams): Promise<{ address: string; txRef: EscrowTxRef }>;
  verifyCustomerDeposit(deal: EscrowDealRef): Promise<boolean>;
  verifyExecutorDeposit(deal: EscrowDealRef): Promise<boolean>;
  verifyReleaseComplete(deal: EscrowDealRef): Promise<boolean>;
  releasePartial(deal: EscrowDealRef, executorAmountNano: bigint): Promise<EscrowTxRef | null>;
  triggerAutoRelease(deal: EscrowDealRef): Promise<EscrowTxRef | null>;
  resolveDispute(deal: EscrowDealRef, refundPercent: number): Promise<EscrowTxRef | null>;
  cancelDeal(deal: EscrowDealRef): Promise<EscrowTxRef | null>;
}

export function isOnChainEscrowAddress(address: string | null | undefined): boolean {
  return Boolean(address && !address.startsWith('mock:'));
}
