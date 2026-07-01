import type { Prisma } from '@prisma/client';
import { DealStatus, DisputeStatus } from '@dontrust/shared';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { isOnChainEscrowAddress } from './types.js';
import {
  fetchVaultDealForDeal,
  VAULT_STATUS_ACTIVE,
  VAULT_STATUS_CANCELLED,
  VAULT_STATUS_COMPLETED,
  VAULT_STATUS_OPEN,
} from './vaultState.js';

type DealWithParticipants = Prisma.DealGetPayload<{ include: { customer: true; executor: true } }>;

function usesVault(deal: { escrowContractAddress: string | null }): boolean {
  return !config.mockBlockchain && isOnChainEscrowAddress(deal.escrowContractAddress);
}

function closedAtNow() {
  return { closedAt: new Date() };
}

const PRE_ACTIVE_SYNC_STATUSES: DealStatus[] = [
  DealStatus.DRAFT,
  DealStatus.AWAITING_CUSTOMER_DEPOSIT,
  DealStatus.AWAITING_EXECUTOR,
  DealStatus.AWAITING_EXECUTOR_DEPOSIT,
];

const SETTLEMENT_SYNC_STATUSES: DealStatus[] = [
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.GRACE_PERIOD,
  DealStatus.RENEGOTIATION,
  DealStatus.DISPUTED,
];

export async function syncDealFromVault(deal: DealWithParticipants): Promise<DealWithParticipants> {
  if (config.mockBlockchain || !usesVault(deal)) return deal;

  const vaultDeal = await fetchVaultDealForDeal(deal);
  if (!vaultDeal) return deal;

  const data: {
    status?: DealStatus;
    depositDeadlineAt?: Date | null;
    closedAt?: Date;
  } = {};

  if (PRE_ACTIVE_SYNC_STATUSES.includes(deal.status as DealStatus)) {
    if (vaultDeal.feePaid && vaultDeal.status === VAULT_STATUS_ACTIVE) {
      data.status = DealStatus.ACTIVE;
      data.depositDeadlineAt = null;
    } else if (vaultDeal.status === VAULT_STATUS_OPEN && vaultDeal.balance > 0n) {
      data.status = deal.executorId
        ? DealStatus.AWAITING_EXECUTOR_DEPOSIT
        : DealStatus.AWAITING_EXECUTOR;
    }
  }

  if (vaultDeal.status === VAULT_STATUS_CANCELLED) {
    if (deal.status !== DealStatus.CANCELLED) {
      data.status = DealStatus.CANCELLED;
      Object.assign(data, closedAtNow());
    }
  }

  if (
    vaultDeal.status === VAULT_STATUS_COMPLETED ||
    (vaultDeal.balance === 0n && vaultDeal.feePaid)
  ) {
    if (
      SETTLEMENT_SYNC_STATUSES.includes(deal.status as DealStatus) ||
      deal.status === DealStatus.ACTIVE
    ) {
      data.status = DealStatus.COMPLETED;
      Object.assign(data, closedAtNow());
    }
  }

  if (Object.keys(data).length === 0) return deal;

  const updated = await prisma.deal.update({
    where: { id: deal.id },
    data,
    include: { customer: true, executor: true },
  });

  if (
    data.status === DealStatus.COMPLETED &&
    deal.status === DealStatus.DISPUTED
  ) {
    await prisma.dispute.updateMany({
      where: { dealId: deal.id, status: { not: DisputeStatus.RESOLVED } },
      data: { status: DisputeStatus.RESOLVED },
    });
  }

  return updated;
}

export async function syncDealFromVaultById(dealId: string): Promise<DealWithParticipants | null> {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true, executor: true },
  });
  if (!deal) return null;
  return syncDealFromVault(deal);
}
