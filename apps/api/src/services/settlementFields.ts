import { amountToChainUnits, Currency, DealStatus, type DealDto } from '@dontrust/shared';
import type { Deal } from '@prisma/client';
import { config } from '../config.js';
import {
  canReadVaultOnChain,
  fetchVaultDealState,
  resolveOnChainDealId,
  resolveEscrowVaultAddress,
} from './blockchain/vaultState.js';

const DAY_MS = 86_400_000;

const SETTLEMENT_STATUSES: DealStatus[] = [
  DealStatus.ACTIVE,
  DealStatus.AWAITING_ACCEPTANCE,
  DealStatus.GRACE_PERIOD,
  DealStatus.RENEGOTIATION,
  DealStatus.DISPUTED,
];

export function computeSettlementDeadlineAt(
  backendDeadline: Date,
  gracePeriodDays: number,
  onChainDeadline: Date | null,
): Date {
  const backendMs = backendDeadline.getTime();
  const chainMs = onChainDeadline?.getTime() ?? backendMs;
  const workMs = Number.isFinite(chainMs) && chainMs > backendMs ? chainMs : backendMs;
  return new Date(workMs + gracePeriodDays * DAY_MS);
}

export function computeEffectiveWorkDeadlineAt(
  backendDeadline: Date,
  onChainDeadline: Date | null,
): Date {
  const backendMs = backendDeadline.getTime();
  const chainMs = onChainDeadline?.getTime() ?? backendMs;
  return Number.isFinite(chainMs) && chainMs > backendMs ? onChainDeadline! : backendDeadline;
}

function mockVaultBalanceNano(deal: Deal): string | null {
  if (deal.status === DealStatus.COMPLETED || deal.status === DealStatus.CANCELLED) {
    return '0';
  }
  if (!SETTLEMENT_STATUSES.includes(deal.status as DealStatus)) {
    return null;
  }
  const amountStr = deal.agreedAmount?.toString() ?? deal.amount.toString();
  try {
    return amountToChainUnits(amountStr, deal.currency as Currency).toString();
  } catch {
    return null;
  }
}

export async function resolveSettlementSnapshot(deal: Deal): Promise<{
  onChainDeadline: Date | null;
  vaultBalanceNano: string | null;
  remainderRequested: boolean;
}> {
  if (canReadVaultOnChain()) {
    const vaultAddress = resolveEscrowVaultAddress();
    if (vaultAddress) {
      const onChainDealId = resolveOnChainDealId(deal);
      try {
        const vaultDeal = await fetchVaultDealState(vaultAddress, onChainDealId);
        if (vaultDeal) {
          return {
            onChainDeadline: new Date(vaultDeal.deadlineUnix * 1000),
            vaultBalanceNano: vaultDeal.balance.toString(),
            remainderRequested: vaultDeal.remainderRequested,
          };
        }
      } catch (err) {
        console.error('[settlement] vault read failed', deal.id, err);
      }
    }
  }

  return {
    onChainDeadline: null,
    vaultBalanceNano: config.mockBlockchain ? mockVaultBalanceNano(deal) : null,
    remainderRequested: false,
  };
}

export async function applySettlementFields(
  dto: DealDto,
  deal: Deal,
): Promise<DealDto> {
  const snapshot = await resolveSettlementSnapshot(deal);
  const onChainDeadline = snapshot.onChainDeadline;
  const settlementDeadlineAt = computeSettlementDeadlineAt(
    deal.deadline,
    deal.gracePeriodDays,
    onChainDeadline,
  );

  dto.settlementDeadlineAt = settlementDeadlineAt.toISOString();
  dto.onChainDeadline = onChainDeadline?.toISOString() ?? null;
  dto.remainderRequested = snapshot.remainderRequested;
  dto.vaultBalanceNano = snapshot.vaultBalanceNano;
  return dto;
}
