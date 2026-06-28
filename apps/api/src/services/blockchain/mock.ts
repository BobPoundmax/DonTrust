import { mockTxHash } from '../../lib/mappers.js';
import type { DeployEscrowParams, EscrowBackend, EscrowDealRef, EscrowTxRef } from './types.js';

export class MockEscrowBackend implements EscrowBackend {
  readonly mode = 'mock' as const;

  async deployEscrow(params: DeployEscrowParams): Promise<{ address: string; txRef: EscrowTxRef }> {
    return {
      address: `mock:${params.dealId}`,
      txRef: { txHash: mockTxHash(), onChain: false },
    };
  }

  async verifyCustomerDeposit(): Promise<boolean> {
    return true;
  }

  async verifyExecutorDeposit(): Promise<boolean> {
    return true;
  }

  async verifyReleaseComplete(): Promise<boolean> {
    return true;
  }

  async releasePartial(): Promise<EscrowTxRef | null> {
    return null;
  }

  async triggerAutoRelease(): Promise<EscrowTxRef | null> {
    return null;
  }

  async resolveDispute(): Promise<EscrowTxRef | null> {
    return null;
  }

  async cancelDeal(): Promise<EscrowTxRef | null> {
    return null;
  }
}
