import type { Deal, User } from '@prisma/client';
import {
  botAvailable,
  buildDealStartAppLink,
  buildOpenAppInlineKeyboard,
  sendDm,
} from '../lib/telegramBot.js';
import { prisma } from '../db.js';
import { normalizeUsername } from '../lib/mappers.js';

function chatDeepLink(dealId: string): string | null {
  const base = buildDealStartAppLink(dealId);
  if (!base) return null;
  return base;
}

export async function notifyNewChatMessage(
  deal: Deal & { customer?: User | null; executor?: User | null },
  senderId: string,
  preview: string,
): Promise<void> {
  if (!botAvailable()) return;

  const recipient =
    senderId === deal.customerId ? deal.executor : deal.customer;
  if (!recipient?.telegramId) return;

  const link = chatDeepLink(deal.id);
  const snippet = preview.length > 120 ? `${preview.slice(0, 117)}…` : preview;
  let text = `💬 Новое сообщение в сделке «${deal.title}»:\n\n${snippet}`;
  if (link) {
    text += `\n\nОткройте чат в приложении.`;
  }

  const keyboard = link
    ? buildOpenAppInlineKeyboard(deal.id)
    : undefined;

  try {
    await sendDm(recipient.telegramId, text, keyboard);
  } catch (err) {
    console.error('[notify] chat message DM failed', err);
  }
}

export async function notifyDealInvite(
  executorUsername: string,
  dealTitle: string,
  dealId: string,
): Promise<void> {
  if (!botAvailable()) return;

  const user = await prisma.user.findFirst({
    where: {
      username: { equals: normalizeUsername(executorUsername), mode: 'insensitive' },
    },
  });
  if (!user?.telegramId) return;

  const text = `📩 Вас пригласили к сделке «${dealTitle}».\n\nОткройте Don Trust, чтобы принять приглашение.`;
  const keyboard = buildOpenAppInlineKeyboard(dealId);

  try {
    await sendDm(user.telegramId, text, keyboard);
  } catch (err) {
    console.error('[notify] deal invite DM failed', err);
  }
}
