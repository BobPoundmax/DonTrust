import {
  buildBotInviteLink,
  buildDealStartAppLink,
  DealStatus,
  type DealDto,
} from '@dontrust/shared';
import type { Deal, User, Prisma } from '@prisma/client';
import { areInviteLinksEnabled, config } from '../config.js';
import { isEscrowOnChainReady, resolveExecutorWallet } from '../services/blockchain/index.js';
import { fetchVaultDealForDeal } from '../services/blockchain/vaultState.js';
import { syncDealFromVault } from '../services/blockchain/vaultSync.js';

type DealWithParticipants = Prisma.DealGetPayload<{ include: { customer: true; executor: true } }>;
import { applySettlementFields } from '../services/settlementFields.js';
import { normalizeUsername, toDealDto } from './mappers.js';
import { prisma } from '../db.js';

export async function isExecutorRegistered(username: string): Promise<boolean> {
  const normalized = normalizeUsername(username);
  const user = await prisma.user.findFirst({
    where: {
      username: { equals: normalized, mode: 'insensitive' },
    },
    select: { id: true },
  });
  return user != null;
}

export function buildDealInviteLink(dealId: string): string | null {
  return buildDealStartAppLink(
    config.telegramBotUsername,
    dealId,
    config.telegramTmaAppShortName,
  );
}

let inviteLinksWarned = false;

function warnInviteLinksDisabled(): void {
  if (inviteLinksWarned) return;
  inviteLinksWarned = true;
  console.warn('[invite] TELEGRAM_BOT_USERNAME not configured — invite links disabled');
}

export function buildBotStartLink(dealId: string): string | null {
  const link = buildBotInviteLink(config.telegramBotUsername, dealId);
  if (!link && !areInviteLinksEnabled()) {
    warnInviteLinksDisabled();
  }
  return link;
}

async function applyInviteFields(
  dto: DealDto,
  dealId: string,
  executorRegistered: boolean,
): Promise<DealDto> {
  dto.executorRegistered = executorRegistered;
  if (!executorRegistered) {
    dto.inviteLink = buildDealInviteLink(dealId);
    dto.botStartLink = buildBotStartLink(dealId);
  }
  return dto;
}

export async function enrichDealDto(
  deal: Deal & { customer?: User; executor?: User | null },
): Promise<DealDto> {
  const withParticipants = deal.customer
    ? (deal as DealWithParticipants)
    : await prisma.deal.findUniqueOrThrow({
        where: { id: deal.id },
        include: { customer: true, executor: true },
      });
  const synced = await syncDealFromVault(withParticipants);
  let dto = toDealDto(synced);
  dto = await applySettlementFields(dto, synced);

  if (!config.mockBlockchain) {
    if (dto.escrowContractAddress) {
      dto.escrowOnChainReady = await isEscrowOnChainReady(dto.escrowContractAddress);
    }
    const vaultDeal =
      dto.escrowContractAddress && dto.escrowOnChainReady
        ? await fetchVaultDealForDeal(synced)
        : null;
    dto.expectedExecutorWallet =
      vaultDeal?.executorAddress ?? (await resolveExecutorWallet(synced));
  }

  if (deal.status !== DealStatus.AWAITING_EXECUTOR) {
    return dto;
  }

  const executorRegistered = await isExecutorRegistered(deal.executorUsername);
  return applyInviteFields(dto, deal.id, executorRegistered);
}

export async function enrichDealDtos(
  deals: Array<Deal & { customer?: User; executor?: User | null }>,
): Promise<DealDto[]> {
  const dtos = await Promise.all(deals.map((deal) => enrichDealDto(deal)));
  return dtos;
}
