import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export function validateInitData(initData: string): TelegramUser {
  if (!config.telegramBotToken && config.nodeEnv === 'development') {
    return parseInitDataUnsafe(initData);
  }

  if (!config.telegramBotToken) {
    throw new Error('TELEGRAM_BOT_TOKEN is required');
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) {
    throw new Error('Missing hash in initData');
  }

  params.delete('hash');
  const entries = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = createHmac('sha256', 'WebAppData')
    .update(config.telegramBotToken)
    .digest();

  const calculatedHash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const hashBuffer = Buffer.from(hash, 'hex');
  const calculatedBuffer = Buffer.from(calculatedHash, 'hex');

  if (
    hashBuffer.length !== calculatedBuffer.length ||
    !timingSafeEqual(hashBuffer, calculatedBuffer)
  ) {
    throw new Error('Invalid initData signature');
  }

  const authDate = Number(params.get('auth_date') ?? 0);
  const maxAge = 86400;
  if (Date.now() / 1000 - authDate > maxAge) {
    throw new Error('initData expired');
  }

  return parseInitDataUnsafe(initData);
}

function parseInitDataUnsafe(initData: string): TelegramUser {
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) {
    if (config.nodeEnv === 'development') {
      return { id: 1, username: 'dev_user', first_name: 'Dev' };
    }
    throw new Error('Missing user in initData');
  }
  return JSON.parse(userRaw) as TelegramUser;
}
