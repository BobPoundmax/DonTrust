import { buildDealStartAppLink } from '@dontrust/shared';
import { config, isAdminBotConfigured, isBotConfigured, setTelegramBotUsername } from '../config.js';

const BOT_API = 'https://api.telegram.org/bot';

export interface TelegramInlineKeyboard {
  inline_keyboard: Array<Array<Record<string, unknown>>>;
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

export class TelegramBotError extends Error {
  constructor(
    message: string,
    readonly method: string,
  ) {
    super(message);
    this.name = 'TelegramBotError';
  }
}

async function callTelegramBotApi<T>(
  token: string,
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`${BOT_API}${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as TelegramApiResponse<T>;
  if (!data.ok) {
    throw new TelegramBotError(data.description ?? `Bot API ${method} failed`, method);
  }

  return data.result as T;
}

export async function callBotApi<T>(
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  if (!config.telegramBotToken) {
    throw new TelegramBotError('TELEGRAM_BOT_TOKEN not configured', method);
  }

  return callTelegramBotApi<T>(config.telegramBotToken, method, body);
}

async function callAdminBotApi<T>(
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  if (!config.telegramBotAdminToken) {
    throw new TelegramBotError('TELEGRAM_BOT_ADMIN_TOKEN not configured', method);
  }

  return callTelegramBotApi<T>(config.telegramBotAdminToken, method, body);
}

export function getTmaWebAppUrl(): string | null {
  return config.telegramTmaUrl || null;
}

interface TelegramBotUser {
  username?: string;
}

/** Resolve bot @username from token when TELEGRAM_BOT_USERNAME env is missing. */
export async function resolveBotUsername(): Promise<boolean> {
  if (config.telegramBotUsername) return true;
  if (!isBotConfigured()) return false;

  try {
    const me = await callBotApi<TelegramBotUser>('getMe', {});
    if (!me.username) {
      console.warn('[bot] getMe returned no username — invite links disabled');
      return false;
    }
    setTelegramBotUsername(me.username);
    console.log(`[bot] Resolved username from getMe: @${me.username}`);
    return true;
  } catch (err) {
    console.warn('[bot] getMe failed — invite links disabled', err);
    return false;
  }
}

export function buildDealStartAppLinkForConfig(dealId: string): string | null {
  return buildDealStartAppLink(
    config.telegramBotUsername,
    dealId,
    config.telegramTmaAppShortName,
  );
}

export type AppKeyboardIntent = 'default' | 'invite' | 'invites' | 'deal';

export function buildOpenAppInlineKeyboard(
  dealId?: string,
  intent: AppKeyboardIntent = dealId ? 'invite' : 'default',
): TelegramInlineKeyboard {
  const tmaUrl = getTmaWebAppUrl();
  const row: Array<Record<string, unknown>> = [];
  const baseUrl = tmaUrl?.replace(/\/$/, '');

  if (dealId && intent === 'invite') {
    if (baseUrl) {
      row.push({
        text: 'Принять сделку',
        web_app: { url: `${baseUrl}/invites` },
      });
    } else {
      const dealLink = buildDealStartAppLinkForConfig(dealId);
      if (dealLink) {
        row.push({
          text: 'Принять сделку',
          url: dealLink,
        });
      }
    }
  } else if (intent === 'invites' && baseUrl) {
    row.push({
      text: 'Принять сделку',
      web_app: { url: `${baseUrl}/invites` },
    });
  } else if (dealId && intent === 'deal') {
    if (baseUrl) {
      row.push({
        text: 'Открыть сделку',
        web_app: { url: `${baseUrl}/deals/${dealId}` },
      });
    } else {
      const dealLink = buildDealStartAppLinkForConfig(dealId);
      if (dealLink) {
        row.push({
          text: 'Открыть сделку',
          url: dealLink,
        });
      }
    }
  } else if (tmaUrl) {
    row.push({
      text: 'Открыть Don Trust',
      web_app: { url: tmaUrl },
    });
  }

  return { inline_keyboard: row.length > 0 ? [row] : [] };
}

export async function sendDm(
  telegramId: string | number,
  text: string,
  replyMarkup?: TelegramInlineKeyboard,
): Promise<void> {
  const body: Record<string, unknown> = {
    chat_id: telegramId,
    text,
    parse_mode: 'HTML',
  };
  if (replyMarkup && replyMarkup.inline_keyboard.length > 0) {
    body.reply_markup = replyMarkup;
  }
  await callBotApi('sendMessage', body);
}

export async function setDefaultMenuButton(text = 'Открыть Don Trust'): Promise<void> {
  const tmaUrl = getTmaWebAppUrl();
  if (!tmaUrl) {
    console.warn('[bot] TELEGRAM_TMA_URL not set — skipping setChatMenuButton');
    return;
  }

  await callBotApi('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text,
      web_app: { url: tmaUrl },
    },
  });
}

export async function setWebhook(url: string, secret?: string): Promise<void> {
  const body: Record<string, unknown> = {
    url,
    allowed_updates: ['message', 'my_chat_member'],
  };
  if (secret) {
    body.secret_token = secret;
  }
  await callBotApi('setWebhook', body);
}

export async function deleteWebhook(): Promise<void> {
  await callBotApi('deleteWebhook', { drop_pending_updates: false });
}

export async function createForumTopic(
  chatId: string,
  name: string,
): Promise<{ message_thread_id: number }> {
  const topicName = name.length > 128 ? `${name.slice(0, 125)}…` : name;
  return callBotApi('createForumTopic', {
    chat_id: chatId,
    name: topicName,
  });
}

export async function sendToTopic(
  chatId: string,
  threadId: number,
  text: string,
): Promise<void> {
  await callBotApi('sendMessage', {
    chat_id: chatId,
    message_thread_id: threadId,
    text,
  });
}

export async function deleteForumTopic(chatId: string, threadId: number): Promise<void> {
  await callBotApi('deleteForumTopic', {
    chat_id: chatId,
    message_thread_id: threadId,
  });
}

export function botAvailable(): boolean {
  return isBotConfigured();
}

export async function sendAdminDm(
  telegramId: string | number,
  text: string,
  replyMarkup?: TelegramInlineKeyboard,
): Promise<void> {
  const body: Record<string, unknown> = {
    chat_id: telegramId,
    text,
    parse_mode: 'HTML',
  };
  if (replyMarkup && replyMarkup.inline_keyboard.length > 0) {
    body.reply_markup = replyMarkup;
  }
  await callAdminBotApi('sendMessage', body);
}

export async function alertAdminsViaDm(text: string): Promise<void> {
  if (config.adminTelegramIds.length === 0) return;

  if (!isAdminBotConfigured()) {
    console.warn('[bot] TELEGRAM_BOT_ADMIN_TOKEN not set — admin alert skipped');
    return;
  }

  await Promise.all(
    config.adminTelegramIds.map((id) =>
      sendAdminDm(id, text).catch((err) => console.error('[bot] admin alert failed', id, err)),
    ),
  );
}
