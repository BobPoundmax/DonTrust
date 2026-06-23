import {
  buildOpenAppInlineKeyboard,
  botAvailable,
  sendDm,
} from '../lib/telegramBot.js';

const WELCOME_BASE = `Welcome to <b>Don Trust</b> — P2P escrow on TON.

Secure deals with escrow, in-app chat, and AI arbitration.

Tap <b>Open Don Trust</b> below to launch the app.`;

const WELCOME_INVITE_SUFFIX = `

You have a deal invitation. Open Don Trust and accept it in Invites.`;

export async function sendWelcomeMessage(
  telegramId: string | number,
  options?: { dealId?: string },
): Promise<void> {
  if (!botAvailable()) return;

  let text = WELCOME_BASE;
  if (options?.dealId) {
    text = WELCOME_BASE.replace(
      'Tap <b>Open Don Trust</b> below to launch the app.',
      'Tap <b>View invitation</b> below to accept the deal.',
    );
    text += WELCOME_INVITE_SUFFIX;
  }

  const keyboard = buildOpenAppInlineKeyboard(
    options?.dealId,
    options?.dealId ? 'invite' : 'default',
  );
  await sendDm(telegramId, text, keyboard);
}
