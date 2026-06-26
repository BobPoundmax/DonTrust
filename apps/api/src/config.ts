export function getEnv(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required env: ${key}`);
  }
  return value;
}

function normalizeBotUsername(value: string): string {
  return value.replace(/^@/, '').trim();
}

let telegramBotUsername = normalizeBotUsername(process.env.TELEGRAM_BOT_USERNAME ?? '');

export const config = {
  port: Number(process.env.PORT ?? 3001),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: process.env.DATABASE_URL ?? '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  telegramBotAdminToken: process.env.TELEGRAM_BOT_ADMIN_TOKEN ?? '',
  get telegramBotUsername(): string {
    return telegramBotUsername;
  },
  telegramTmaAppShortName: (process.env.TELEGRAM_TMA_APP_SHORT_NAME ?? '').replace(/^\//, ''),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  mockBlockchain: process.env.MOCK_BLOCKCHAIN !== 'false',
  depositPercentDefault: Number(process.env.DEPOSIT_PERCENT_DEFAULT ?? 1),
  gracePeriodDays: Number(process.env.GRACE_PERIOD_DAYS ?? 7),
  adminTelegramIds: (process.env.ADMIN_TELEGRAM_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  telegramTmaUrl: (process.env.TELEGRAM_TMA_URL ?? '').replace(/\/$/, ''),
  telegramWebhookBaseUrl: (process.env.TELEGRAM_WEBHOOK_BASE_URL ?? '').replace(/\/$/, ''),
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET ?? '',
  archiveForumListIds: (process.env.ARCHIVE_FORUM_LIST_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  archiveTopicThreshold: Number(process.env.ARCHIVE_TOPIC_THRESHOLD ?? 900),
  archiveRetentionDays: Number(process.env.ARCHIVE_RETENTION_DAYS ?? 30),
  maxAttachmentBytes: Number(process.env.MAX_ATTACHMENT_BYTES ?? 20 * 1024 * 1024),
  openAiApiKey: process.env.OPENAI_API_KEY ?? '',
  openRouterApiKey: process.env.OPENROUTER_API_KEY ?? '',
  mockAiDelayMs: Number(process.env.MOCK_AI_DELAY_MS ?? 2000),
  summaryIntervalMs: Number(process.env.SUMMARY_INTERVAL_MS ?? 3_600_000),
  summaryMessageThreshold: Number(process.env.SUMMARY_MESSAGE_THRESHOLD ?? 50),
};

export function setTelegramBotUsername(username: string): void {
  telegramBotUsername = normalizeBotUsername(username);
}

export function isBotConfigured(): boolean {
  return Boolean(config.telegramBotToken);
}

export function isAdminBotConfigured(): boolean {
  return Boolean(config.telegramBotAdminToken);
}

export function areInviteLinksEnabled(): boolean {
  return Boolean(config.telegramBotUsername);
}

export function isArchiveConfigured(): boolean {
  return config.archiveForumListIds.length > 0 && isBotConfigured();
}

export function isOpenAiConfigured(): boolean {
  return Boolean(config.openAiApiKey);
}

export function isOpenRouterConfigured(): boolean {
  return Boolean(config.openRouterApiKey);
}

export function isAdminTelegramId(telegramId: string): boolean {
  if (config.adminTelegramIds.length === 0 && config.nodeEnv === 'development') {
    return true;
  }
  return config.adminTelegramIds.includes(telegramId);
}
