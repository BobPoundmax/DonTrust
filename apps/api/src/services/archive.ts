import type { Deal, Message, User } from '@prisma/client';
import { config, isArchiveConfigured } from '../config.js';
import {
  alertAdminsViaDm,
  createForumTopic,
  sendToTopic,
  TelegramBotError,
} from '../lib/telegramBot.js';
import { prisma } from '../db.js';

async function countActiveTopicsForForum(forumChatId: string): Promise<number> {
  return prisma.deal.count({
    where: {
      archiveForumChatId: forumChatId,
      archiveThreadId: { not: null },
      closedAt: null,
    },
  });
}

export async function pickArchiveForum(): Promise<string | null> {
  if (!isArchiveConfigured()) return null;

  for (const forumId of config.archiveForumListIds) {
    const count = await countActiveTopicsForForum(forumId);
    if (count < config.archiveTopicThreshold) {
      return forumId;
    }
  }

  return null;
}

async function alertAdminsForumFull(): Promise<void> {
  const message =
    '⚠️ Don Trust: все archive forum в ARCHIVE_FORUM_LIST_IDS заполнены (порог topic). Создайте новый forum и добавьте chat_id в env.';
  await alertAdminsViaDm(message);
}

export async function ensureArchiveTopic(dealId: string): Promise<void> {
  if (!isArchiveConfigured()) return;

  const deal = await prisma.deal.findUnique({ where: { id: dealId } });
  if (!deal) return;
  if (deal.archiveThreadId != null && deal.archiveForumChatId) return;

  const forumId = await pickArchiveForum();
  if (!forumId) {
    console.error('[archive] all forums full for deal', dealId);
    await alertAdminsForumFull();
    return;
  }

  try {
    const topic = await createForumTopic(forumId, deal.title);
    await prisma.deal.update({
      where: { id: dealId },
      data: {
        archiveForumChatId: forumId,
        archiveThreadId: topic.message_thread_id,
        archiveTopicCreatedAt: new Date(),
      },
    });

    const header = `📁 Archive topic for deal ${deal.id}\nTitle: ${deal.title}`;
    await sendToTopic(forumId, topic.message_thread_id, header);
  } catch (err) {
    if (err instanceof TelegramBotError) {
      console.error('[archive] createForumTopic failed:', err.message);
    } else {
      console.error('[archive] ensureArchiveTopic failed', err);
    }
  }
}

export async function mirrorMessageToArchive(
  deal: Pick<Deal, 'id' | 'archiveForumChatId' | 'archiveThreadId' | 'customerId' | 'executorId'>,
  message: Pick<Message, 'body'>,
  sender: Pick<User, 'username' | 'id'>,
): Promise<void> {
  if (!isArchiveConfigured()) return;
  if (!deal.archiveForumChatId || deal.archiveThreadId == null) return;

  const role =
    sender.id === deal.customerId
      ? 'customer'
      : sender.id === deal.executorId
        ? 'executor'
        : 'user';
  const label = sender.username ? `@${sender.username}` : role;
  const text = `${label} · ${role}: ${message.body}`;

  try {
    await sendToTopic(deal.archiveForumChatId, deal.archiveThreadId, text);
  } catch (err) {
    console.error('[archive] mirror failed for deal', deal.id, err);
  }
}
