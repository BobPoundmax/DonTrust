import {
  buildBotInviteLink,
  buildDealStartAppLink,
  DealStatus,
  type DealDto,
} from '@dontrust/shared';
import type { Deal, User } from '@prisma/client';
import { areInviteLinksEnabled, config } from '../config.js';
import { isEscrowOnChainReady } from '../services/blockchain/index.js';
import { fetchDealEscrowExecutorAddress } from '../services/blockchain/contractState.js';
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
  const dto = toDealDto(deal);
  if (!config.mockBlockchain && dto.escrowContractAddress) {
    dto.escrowOnChainReady = await isEscrowOnChainReady(dto.escrowContractAddress);
    if (dto.escrowOnChainReady) {
      dto.expectedExecutorWallet =
        (await fetchDealEscrowExecutorAddress(dto.escrowContractAddress)) ?? null;
    }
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
  const dtos = deals.map(toDealDto);
  const awaiting = deals.filter((d) => d.status === DealStatus.AWAITING_EXECUTOR);
  if (awaiting.length === 0) {
    return dtos;
  }

  const registeredByUsername = new Map<string, boolean>();
  for (const deal of awaiting) {
    if (!registeredByUsername.has(deal.executorUsername)) {
      registeredByUsername.set(
        deal.executorUsername,
        await isExecutorRegistered(deal.executorUsername),
      );
    }
  }

  return Promise.all(
    dtos.map(async (dto, index) => {
      const deal = deals[index];
      if (deal.status !== DealStatus.AWAITING_EXECUTOR) {
        return dto;
      }
      const executorRegistered = registeredByUsername.get(deal.executorUsername)!;
      return applyInviteFields(dto, deal.id, executorRegistered);
    }),
  );
}
