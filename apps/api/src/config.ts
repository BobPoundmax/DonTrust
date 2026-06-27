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

export type TonNetwork = 'testnet' | 'mainnet';

function parseTonNetwork(value: string | undefined): TonNetwork {
  return value === 'mainnet' ? 'mainnet' : 'testnet';
}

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
  tonNetwork: parseTonNetwork(process.env.TON_NETWORK),
  platformWalletMnemonic: process.env.PLATFORM_WALLET_MNEMONIC ?? '',
  platformTreasuryAddress: process.env.PLATFORM_TREASURY_ADDRESS ?? '',
  platformOracleAddress: process.env.PLATFORM_ORACLE_ADDRESS ?? '',
  escrowFactoryAddress: process.env.ESCROW_FACTORY_ADDRESS ?? '',
  toncenterApiKey: process.env.TONCENTER_API_KEY ?? '',
  usdtJettonMaster:
    process.env.USDT_JETTON_MASTER ??
    process.env.VITE_USDT_JETTON_MASTER ??
    'kQD0GKBM8ZbryVk2aESmzfU6b9b_8era_IkvBSELujFZPsyy',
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

export function isPlatformWalletConfigured(): boolean {
  return config.platformWalletMnemonic.trim().split(/\s+/).length >= 12;
}

export function isPlatformTreasuryConfigured(): boolean {
  return Boolean(config.platformTreasuryAddress.trim());
}

export function isPlatformOracleConfigured(): boolean {
  return Boolean(config.platformOracleAddress.trim());
}

export function isEscrowFactoryConfigured(): boolean {
  return Boolean(config.escrowFactoryAddress.trim());
}

export function isBlockchainSigningConfigured(): boolean {
  return (
    !config.mockBlockchain &&
    isPlatformWalletConfigured() &&
    isPlatformOracleConfigured() &&
    isEscrowFactoryConfigured()
  );
}
