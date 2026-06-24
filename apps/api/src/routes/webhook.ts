import { Hono } from 'hono';
import { config } from '../config.js';
import { listInvites, upsertUserFromTelegram } from '../services/deals.js';
import { sendWelcomeMessage } from '../services/botWelcome.js';

interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
}

interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: { id: number; type: string };
  text?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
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
