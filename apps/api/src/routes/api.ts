import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  areInviteLinksEnabled,
  config,
  isAdminTelegramId,
  isArchiveConfigured,
  isBotConfigured,
} from '../config.js';
import { signToken } from '../lib/jwt.js';
import { validateInitData } from '../lib/telegram.js';
import { enrichDealDto } from '../lib/inviteLink.js';
import { toUserDto } from '../lib/mappers.js';
import { authMiddleware, type AuthVariables } from '../middleware/auth.js';
import {
  acceptAiDisputeResolution,
  acceptDeal,
  appealDispute,
  cancelDeal,
  createDeal,
  executorAgreeRenegotiation,
  getDealForUser,
  getDispute,
  listDealsForUser,
  listHistory,
  listInvites,
  listMessages,
  listMockTransactions,
  mockCustomerDeposit,
  mockExecutorDeposit,
  mockResolveDispute,
  openDispute,
  postMessage,
  processAcceptance,
  updateWallet,
  uploadResult,
  upsertUserFromTelegram,
} from '../services/deals.js';
import type {
  AcceptanceRequest,
  AppealDisputeRequest,
  CreateDealRequest,
  OpenDisputeRequest,
} from '@dontrust/shared';

const app = new Hono<{ Variables: AuthVariables }>();

app.get('/health', (c) =>
  c.json({
    ok: true,
    mockBlockchain: config.mockBlockchain,
    inviteLinksEnabled: areInviteLinksEnabled(),
    botConfigured: isBotConfigured(),
    archiveConfigured: isArchiveConfigured(),
    webhookConfigured: Boolean(config.telegramWebhookBaseUrl),
    tmaUrlConfigured: Boolean(config.telegramTmaUrl),
  }),
);

app.post('/auth/telegram', async (c) => {
  const body = await c.req.json<{ initData: string }>();
  if (!body.initData) {
    throw new HTTPException(400, { message: 'initData required' });
  }

  const tgUser = validateInitData(body.initData);
  const user = await upsertUserFromTelegram({
    telegramId: String(tgUser.id),
    username: tgUser.username,
    firstName: tgUser.first_name,
  });

  const token = await signToken({ sub: user.id, telegramId: user.telegramId });
  return c.json({ token, user: toUserDto(user) });
});

app.post('/auth/telegram-admin', async (c) => {
  const body = await c.req.json<{ initData: string }>();
  if (!body.initData) {
    throw new HTTPException(400, { message: 'initData required' });
  }

  const tgUser = validateInitData(body.initData, 'admin');
  const telegramId = String(tgUser.id);
  if (!isAdminTelegramId(telegramId)) {
    throw new HTTPException(403, { message: 'Admin access denied' });
  }

  const user = await upsertUserFromTelegram({
    telegramId,
    username: tgUser.username,
    firstName: tgUser.first_name,
  });

  const token = await signToken({ sub: user.id, telegramId: user.telegramId });
  return c.json({ token, user: toUserDto(user) });
});

app.use('/me', authMiddleware);
app.use('/me/*', authMiddleware);
app.use('/deals', authMiddleware);
app.use('/deals/*', authMiddleware);
app.use('/invites', authMiddleware);
app.use('/history', authMiddleware);

app.get('/me', async (c) => {
  const userId = c.get('userId');
  const { prisma } = await import('../db.js');
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return c.json(toUserDto(user));
});

app.patch('/me', async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<{ walletAddress?: string | null }>();
  const user = await updateWallet(userId, body.walletAddress ?? null);
  return c.json(toUserDto(user));
});

app.get('/deals', async (c) => {
  const userId = c.get('userId');
  const open = c.req.query('open') === 'true';
  const deals = await listDealsForUser(userId, open);
  return c.json(deals);
});

app.post('/deals', async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<CreateDealRequest>();
  const deal = await createDeal(userId, body);
  return c.json(deal, 201);
});

app.get('/deals/:id', async (c) => {
  const userId = c.get('userId');
  const deal = await getDealForUser(c.req.param('id'), userId);
  return c.json(await enrichDealDto(deal));
});

app.post('/deals/:id/deposits/customer', async (c) => {
  const deal = await mockCustomerDeposit(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/accept', async (c) => {
  const deal = await acceptDeal(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/deposits/executor', async (c) => {
  const deal = await mockExecutorDeposit(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/cancel', async (c) => {
  const deal = await cancelDeal(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.get('/deals/:id/messages', async (c) => {
  const messages = await listMessages(c.req.param('id'), c.get('userId'));
  return c.json(messages);
});

app.post('/deals/:id/messages', async (c) => {
  const body = await c.req.json<{ body: string }>();
  const message = await postMessage(c.req.param('id'), c.get('userId'), body.body);
  return c.json(message, 201);
});

app.post('/deals/:id/result', async (c) => {
  const body = await c.req.json<{ note: string; url?: string }>();
  const deal = await uploadResult(c.req.param('id'), c.get('userId'), body);
  return c.json(deal);
});

app.post('/deals/:id/acceptance', async (c) => {
  const body = await c.req.json<AcceptanceRequest>();
  const deal = await processAcceptance(c.req.param('id'), c.get('userId'), body);
  return c.json(deal);
});

app.post('/deals/:id/renegotiation/agree', async (c) => {
  const deal = await executorAgreeRenegotiation(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/dispute', async (c) => {
  const body = await c.req.json<OpenDisputeRequest>();
  const deal = await openDispute(c.req.param('id'), c.get('userId'), body);
  return c.json(deal);
});

app.get('/deals/:id/dispute', async (c) => {
  const dispute = await getDispute(c.req.param('id'), c.get('userId'));
  return c.json(dispute);
});

app.post('/deals/:id/dispute/mock-resolve', async (c) => {
  const result = await mockResolveDispute(c.req.param('id'), c.get('userId'));
  return c.json(result);
});

app.post('/deals/:id/dispute/accept-ai', async (c) => {
  const result = await acceptAiDisputeResolution(c.req.param('id'), c.get('userId'));
  return c.json(result);
});

app.post('/deals/:id/dispute/appeal', async (c) => {
  const body = await c.req.json<AppealDisputeRequest>();
  const result = await appealDispute(c.req.param('id'), c.get('userId'), body.reason);
  return c.json(result);
});

app.get('/deals/:id/transactions', async (c) => {
  const txs = await listMockTransactions(c.req.param('id'), c.get('userId'));
  return c.json(txs);
});

app.get('/invites', async (c) => {
  const { prisma } = await import('../db.js');
  const user = await prisma.user.findUniqueOrThrow({ where: { id: c.get('userId') } });
  const invites = await listInvites(user);
  return c.json(invites);
});

app.get('/history', async (c) => {
  const deals = await listHistory(c.get('userId'));
  return c.json(deals);
});

export { app as apiRoutes };
