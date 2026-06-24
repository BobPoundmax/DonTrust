import {
  buildOpenAppInlineKeyboard,
  botAvailable,
  sendDm,
  type AppKeyboardIntent,
} from '../lib/telegramBot.js';

const WELCOME_BASE = `Добро пожаловать в <b>Don Trust</b> — P2P-эскроу на TON.

Безопасные сделки с эскроу, чатом в приложении и AI-арбитражем.

Нажмите <b>Открыть Don Trust</b> ниже, чтобы запустить приложение.`;

const WELCOME_INVITE_DEEPLINK = `Добро пожаловать в <b>Don Trust</b> — P2P-эскроу на TON.

Вас пригласили к сделке. Нажмите <b>Принять сделку</b> ниже, чтобы посмотреть приглашение.`;

function inviteWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'приглашение';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'приглашения';
  return 'приглашений';
}

function pendingInvitesSuffix(count: number): string {
  return `\n\n📩 У вас ${count} непринятых ${inviteWord(count)} на сделки. Откройте раздел «Принять сделку».`;
}

export async function sendWelcomeMessage(
  telegramId: string | number,
  options?: { dealId?: string; pendingInviteCount?: number },
): Promise<void> {
  if (!botAvailable()) return;

  const pendingCount = options?.pendingInviteCount ?? 0;

  let text: string;
  let intent: AppKeyboardIntent;

  if (options?.dealId) {
    text = WELCOME_INVITE_DEEPLINK;
    intent = 'invite';
  } else if (pendingCount > 0) {
    text = WELCOME_BASE + pendingInvitesSuffix(pendingCount);
    intent = 'invites';
  } else {
    text = WELCOME_BASE;
    intent = 'default';
  }

  const keyboard = buildOpenAppInlineKeyboard(
    options?.dealId,
    intent,
  );
  await sendDm(telegramId, text, keyboard);
}
