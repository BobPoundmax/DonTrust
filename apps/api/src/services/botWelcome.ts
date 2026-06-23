import {
  buildOpenAppInlineKeyboard,
  botAvailable,
  sendDm,
} from '../lib/telegramBot.js';

const WELCOME_BASE = `Добро пожаловать в <b>Don Trust</b> — P2P escrow на TON.

Безопасные сделки: escrow, чат, AI-арбитраж.

Нажмите «Open Don Trust» ниже, чтобы открыть приложение.`;

const WELCOME_INVITE_SUFFIX = `

Вас пригласили к сделке. Сначала откройте приложение, чтобы принять приглашение.`;

export async function sendWelcomeMessage(
  telegramId: string | number,
  options?: { dealId?: string },
): Promise<void> {
  if (!botAvailable()) return;

  let text = WELCOME_BASE;
  if (options?.dealId) {
    text += WELCOME_INVITE_SUFFIX;
  }

  const keyboard = buildOpenAppInlineKeyboard(options?.dealId);
  await sendDm(telegramId, text, keyboard);
}
