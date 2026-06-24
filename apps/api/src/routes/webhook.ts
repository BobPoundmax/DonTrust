import { Hono } from 'hono';
import { config } from '../config.js';
import { alertAdminsViaDm } from '../lib/telegramBot.js';
import { listInvites, upsertUserFromTelegram } from '../services/deals.js';
import { sendWelcomeMessage } from '../services/botWelcome.js';

interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
}

interface TelegramChat {
  id: number;
  type: string;
  title?: string;
  is_forum?: boolean;
}

interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
}

interface TelegramChatMemberUpdated {
  chat: TelegramChat;
  new_chat_member: { status: string; user?: TelegramUser };
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  my_chat_member?: TelegramChatMemberUpdated;
}

async function handleForumSetupDetection(update: TelegramUpdate): Promise<void> {
  const memberUpdate = update.my_chat_member;
  if (!memberUpdate) return;

  const { chat, new_chat_member: member } = memberUpdate;
  if (member.status !== 'administrator') return;
  if (chat.type !== 'supergroup' || !chat.is_forum) return;

  const title = chat.title ?? 'Archive forum';
  const message =
    `📁 <b>Archive forum detected</b>\n\n` +
    `Group: ${title}\n` +
    `chat_id: <code>${chat.id}</code>\n\n` +
    `Add to API env <code>ARCHIVE_FORUM_LIST_IDS=${chat.id}</code> on Render and redeploy API.`;

  console.log(`[archive-setup] forum supergroup detected: ${chat.id} (${title})`);
  await alertAdminsViaDm(message);
}

export const webhookRoutes = new Hono();

webhookRoutes.post('/webhooks/telegram', async (c) => {
  if (config.telegramWebhookSecret) {
    const secret = c.req.header('X-Telegram-Bot-Api-Secret-Token');
    if (secret !== config.telegramWebhookSecret) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
  }

  if (!config.telegramBotToken) {
    return c.json({ ok: true, skipped: true });
  }

  let update: TelegramUpdate;
  try {
    update = await c.req.json<TelegramUpdate>();
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400);
  }

  try {
    await handleForumSetupDetection(update);
  } catch (err) {
    console.error('[webhook] forum setup detection failed', err);
  }

  const message = update.message;
  if (!message?.text?.startsWith('/start') || !message.from) {
    return c.json({ ok: true });
  }

  const telegramId = String(message.from.id);
  const startPayload = message.text.split(/\s+/)[1]?.trim();

  try {
    const user = await upsertUserFromTelegram({
      telegramId,
      username: message.from.username,
      firstName: message.from.first_name,
    });

    let dealId: string | undefined;
    if (startPayload?.startsWith('inv_')) {
      dealId = startPayload.slice('inv_'.length);
      if (!dealId) dealId = undefined;
    }

    const pendingInviteCount = dealId ? 0 : (await listInvites(user)).length;

    await sendWelcomeMessage(telegramId, {
      dealId,
      pendingInviteCount,
    });
  } catch (err) {
    console.error('[webhook] /start handler failed', err);
  }

  return c.json({ ok: true });
});
