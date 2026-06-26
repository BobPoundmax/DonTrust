import type { Deal, Message, User } from '@prisma/client';
import { config, isArchiveConfigured } from '../config.js';
import {
  alertAdminsViaDm,
  createForumTopic,
  deleteForumTopic,
  getChatInfo,
  sendDocumentToTopic,
  sendPhotoToTopic,
  sendToTopic,
  TelegramBotError,
} from '../lib/telegramBot.js';
import { prisma } from '../db.js';

export interface ArchiveForumStatus {
  chatId: string;
  ok: boolean;
  title?: string;
  isForum?: boolean;
  error?: string;
}

async function countActiveTopicsForForum(forumChatId: string): Promise<number> {
  return prisma.deal.count({
    where: {
      archiveForumChatId: forumChatId,
      archiveThreadId: { not: null },
      closedAt: null,
    },
  });
}

export async function verifyArchiveForums(): Promise<ArchiveForumStatus[]> {
  if (!isArchiveConfigured()) return [];

  const results: ArchiveForumStatus[] = [];
  for (const chatId of config.archiveForumListIds) {
    try {
      const chat = await getChatInfo(chatId);
      results.push({
        chatId,
        ok: chat.type === 'supergroup' && Boolean(chat.is_forum),
        title: chat.title,
        isForum: chat.is_forum,
      });
    } catch (err) {
      results.push({
        chatId,
        ok: false,
        error: err instanceof TelegramBotError ? err.message : String(err),
      });
    }
  }
  return results;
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

function senderLabel(
  deal: Pick<Deal, 'customerId' | 'executorId'>,
  sender: Pick<User, 'username' | 'id'>,
): string {
  const role =
    sender.id === deal.customerId
      ? 'customer'
      : sender.id === deal.executorId
        ? 'executor'
        : 'user';
  const label = sender.username ? `@${sender.username}` : role;
  return `${label} · ${role}`;
}

export async function mirrorMessageToArchive(
  deal: Pick<Deal, 'id' | 'archiveForumChatId' | 'archiveThreadId' | 'customerId' | 'executorId'>,
  message: Pick<Message, 'body' | 'attachmentType' | 'attachmentName' | 'telegramFileId'>,
  sender: Pick<User, 'username' | 'id'>,
  fileBuffer?: Buffer,
  mimeType?: string,
): Promise<void> {
  if (!isArchiveConfigured()) return;
  if (!deal.archiveForumChatId || deal.archiveThreadId == null) return;

  const label = senderLabel(deal, sender);

  try {
    if (message.attachmentType && fileBuffer && message.attachmentName && mimeType) {
      const caption = message.body ? `${label}: ${message.body}` : label;
      if (message.attachmentType === 'photo') {
        await sendPhotoToTopic(
          deal.archiveForumChatId,
          deal.archiveThreadId,
          fileBuffer,
          message.attachmentName,
          mimeType,
          caption,
        );
      } else {
        await sendDocumentToTopic(
          deal.archiveForumChatId,
          deal.archiveThreadId,
          fileBuffer,
          message.attachmentName,
          mimeType,
          caption,
        );
      }
      return;
    }

    if (message.body) {
      const text = `${label}: ${message.body}`;
      await sendToTopic(deal.archiveForumChatId, deal.archiveThreadId, text);
    }
  } catch (err) {
    console.error('[archive] mirror failed for deal', deal.id, err);
  }
}

export async function mirrorAuditToArchive(
  deal: Pick<Deal, 'id' | 'archiveForumChatId' | 'archiveThreadId'>,
  event: 'edit' | 'delete',
  sender: Pick<User, 'username' | 'id'>,
  timestamp: Date,
): Promise<void> {
  if (!isArchiveConfigured()) return;
  if (!deal.archiveForumChatId || deal.archiveThreadId == null) return;

  const icon = event === 'edit' ? '✏️ EDIT' : '🗑 DELETED';
  const label = sender.username ? `@${sender.username}` : sender.id;
  const text = `${icon} by ${label} · ${timestamp.toISOString()}`;

  try {
    await sendToTopic(deal.archiveForumChatId, deal.archiveThreadId, text);
  } catch (err) {
    console.error('[archive] audit mirror failed', deal.id, err);
  }
}

export async function mirrorSystemToArchive(
  deal: Pick<Deal, 'id' | 'archiveForumChatId' | 'archiveThreadId'>,
  text: string,
): Promise<void> {
  if (!isArchiveConfigured()) return;
  if (!deal.archiveForumChatId || deal.archiveThreadId == null) return;

  try {
    await sendToTopic(deal.archiveForumChatId, deal.archiveThreadId, `🤖 ${text}`);
  } catch (err) {
    console.error('[archive] system mirror failed', deal.id, err);
  }
}

export async function sendSummaryToArchive(
  deal: Pick<Deal, 'id' | 'archiveForumChatId' | 'archiveThreadId' | 'title'>,
  summary: string,
): Promise<void> {
  if (!isArchiveConfigured()) return;
  if (!deal.archiveForumChatId || deal.archiveThreadId == null) return;

  const text = `📋 AI Summary — ${deal.title}\n\n${summary}`;
  try {
    await sendToTopic(deal.archiveForumChatId, deal.archiveThreadId, text);
  } catch (err) {
    console.error('[archive] summary failed', deal.id, err);
  }
}

export async function processArchiveRetention(): Promise<number> {
  if (!isArchiveConfigured()) return 0;

  const cutoff = new Date(Date.now() - config.archiveRetentionDays * 86400000);
  const deals = await prisma.deal.findMany({
    where: {
      closedAt: { lte: cutoff },
      archiveThreadId: { not: null },
      archiveForumChatId: { not: null },
    },
  });

  let deleted = 0;
  for (const deal of deals) {
    if (!deal.archiveForumChatId || deal.archiveThreadId == null) continue;
    try {
      await deleteForumTopic(deal.archiveForumChatId, deal.archiveThreadId);
      await prisma.deal.update({
        where: { id: deal.id },
        data: { archiveThreadId: null },
      });
      deleted += 1;
    } catch (err) {
      console.error('[archive] retention delete failed', deal.id, err);
      await alertAdminsViaDm(
        `⚠️ Failed to delete archive topic for deal ${deal.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return deleted;
}
