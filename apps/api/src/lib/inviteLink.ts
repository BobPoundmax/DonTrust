import { DealStatus, type DealDto } from '@dontrust/shared';
import type { Deal, User } from '@prisma/client';
import { config } from '../config.js';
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
  if (!config.telegramBotUsername) return null;

  const base = config.telegramTmaAppShortName
    ? `https://t.me/${config.telegramBotUsername}/${config.telegramTmaAppShortName}`
    : `https://t.me/${config.telegramBotUsername}`;

  return `${base}?startapp=deal_${dealId}`;
}

export function buildBotStartLink(dealId: string): string | null {
  if (!config.telegramBotUsername) return null;
  return `https://t.me/${config.telegramBotUsername}?start=inv_${dealId}`;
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
