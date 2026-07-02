import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { config } from './config.js';
import { startArchiveRetentionCron } from './cron/archiveRetention.js';
import { startGraceCron } from './cron/grace.js';
import { startOfferDepositTimeoutCron } from './cron/offerDepositTimeout.js';
import { startLazySummaryCron, startNotificationCron, startAiRetryCron } from './cron/notifications.js';
import { ensureAiPlatformConfig } from './services/ai/config.js';
import { setupTelegramBot } from './lib/botStartup.js';
import { adminRoutes } from './routes/admin.js';
import { apiRoutes } from './routes/api.js';
import { webhookRoutes } from './routes/webhook.js';
import { ensurePlatformConfig } from './services/platform.js';
import { validateBlockchainStartup } from './services/blockchain/startupValidation.js';

const app = new Hono();

app.use(
  '*',
  cors({
    origin: config.corsOrigin.split(',').map((s) => s.trim()),
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  }),
);

app.route('/', apiRoutes);
app.route('/', adminRoutes);
app.route('/', webhookRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: 'Something went wrong. Try again in a moment.' }, 500);
});

void ensurePlatformConfig().catch((err) => {
  console.error('[startup] platform config init failed', err);
});

void ensureAiPlatformConfig().catch((err) => {
  console.error('[startup] AI platform config init failed', err);
});

void validateBlockchainStartup().catch((err) => {
  console.error('[startup] blockchain validation failed', err);
});

startGraceCron();
startNotificationCron();
startLazySummaryCron();
startAiRetryCron();
startArchiveRetentionCron();
startOfferDepositTimeoutCron();

void (async () => {
  await setupTelegramBot();
  console.log(`Don Trust API listening on :${config.port} (mock=${config.mockBlockchain})`);
  serve({ fetch: app.fetch, port: config.port });
})();
