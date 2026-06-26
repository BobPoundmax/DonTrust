import type { Deal, Message, User } from '@prisma/client';
import { prisma } from '../db.js';
import { checkModeration, detectDeadlineExtension } from '../services/ai/chat.js';
import { mirrorSystemToArchive } from './archive.js';

const SYSTEM_SENDER_PREFIX = '__system__';

export function isSystemMessageBody(body: string | null | undefined): boolean {
  return Boolean(body?.startsWith(SYSTEM_SENDER_PREFIX));
}

export async function postSystemMessage(dealId: string, text: string): Promise<void> {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { customer: true },
  });
  if (!deal) return;

  const systemUserId = deal.customerId;
  await prisma.message.create({
    data: {
      dealId,
      senderId: systemUserId,
      body: `${SYSTEM_SENDER_PREFIX}${text}`,
    },
  });

  void mirrorSystemToArchive(deal, text);
}

export async function runMessageModeration(
  deal: Deal,
  message: Message,
  sender: User,
): Promise<void> {
  if (!message.body || isSystemMessageBody(message.body)) return;

  const moderation = await checkModeration(message.body);
  if (moderation.flagged) {
    await postSystemMessage(
      deal.id,
      `🛑 Сообщение содержит недопустимый контент (${moderation.reason ?? 'rules'}). Обсуждайте спорные вопросы через раздел «Спор» в приложении.`,
    );
    return;
  }

  const extension = await detectDeadlineExtension(message.body);
  if (extension.detected && extension.newDeadline) {
    await prisma.deal.update({
      where: { id: deal.id },
      data: {
        deadline: extension.newDeadline,
        deadlineReminderSentAt: null,
      },
    });

    const formatted = extension.newDeadline.toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    await postSystemMessage(
      deal.id,
      `✅ Дедлайн обновлён по договорённости в чате: ${formatted}`,
    );
    void mirrorSystemToArchive(
      deal,
      `Deadline updated to ${extension.newDeadline.toISOString()} (detected from chat)`,
    );
  }
}
