import { config, isArchiveConfigured, isBotConfigured } from '../config.js';
import { resolveBotUsername, setDefaultMenuButton, setWebhook } from '../lib/telegramBot.js';
import { verifyArchiveForums } from '../services/archive.js';

export async function setupTelegramBot(): Promise<void> {
  if (!isBotConfigured()) {
    console.log('[bot] TELEGRAM_BOT_TOKEN not set — bot features disabled');
    return;
  }

  await resolveBotUsername();

  if (isArchiveConfigured()) {
    const forums = await verifyArchiveForums();
    for (const f of forums) {
      if (f.ok) {
        console.log(`[archive] forum verified: ${f.chatId} (${f.title})`);
      } else {
        console.warn(`[archive] forum check failed: ${f.chatId} — ${f.error ?? 'not a forum supergroup'}`);
      }
    }
  } else {
    console.warn('[archive] ARCHIVE_FORUM_LIST_IDS not set — mirror and file uploads disabled');
  }

  try {
    await setDefaultMenuButton();
    console.log('[bot] Menu button configured');
  } catch (err) {
    console.error('[bot] setChatMenuButton failed', err);
  }

  const webhookBase = config.telegramWebhookBaseUrl;
  if (!webhookBase) {
    if (config.nodeEnv === 'production') {
      console.warn('[bot] TELEGRAM_WEBHOOK_BASE_URL not set — webhook not registered');
    }
    return;
  }

  const webhookUrl = `${webhookBase}/webhooks/telegram`;
  try {
    await setWebhook(webhookUrl, config.telegramWebhookSecret || undefined);
    console.log('[bot] Webhook registered:', webhookUrl);
  } catch (err) {
    console.error('[bot] setWebhook failed', err);
  }
}
