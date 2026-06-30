import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  areInviteLinksEnabled,
  config,
  isAdminTelegramId,
  isArchiveConfigured,
  isBlockchainSigningConfigured,
  isBotConfigured,
  isEscrowFactoryConfigured,
  isOpenRouterConfigured,
  isPlatformOracleConfigured,
  isPlatformTreasuryConfigured,
  isPlatformWalletConfigured,
} from '../config.js';
import { signToken } from '../lib/jwt.js';
import { validateInitData } from '../lib/telegram.js';
import { enrichDealDto } from '../lib/inviteLink.js';
import { toUserDto } from '../lib/mappers.js';
import { authMiddleware, type AuthVariables } from '../middleware/auth.js';
import { verifyArchiveForums } from '../services/archive.js';
import {
  acceptAiDisputeResolution,
  acceptDeal,
  addDisputeEvidence,
  appealDispute,
  cancelDeal,
  declineOffer,
  confirmCustomerDeposit,
  confirmExecutorDeposit,
  createDeal,
  deleteMessage,
  editMessage,
  executorAgreeRenegotiation,
  ensureDealEscrowDeployed,
  getDealForUser,
  reconcileDealStatusWithChain,
  getDispute,
  getMessageAttachment,
  listDealsForUser,
  listDisputeEvidence,
  listHistory,
  listInvites,
  listMessages,
  listMockTransactions,
  mockResolveDispute,
  openDispute,
  postMessage,
  postMessageWithAttachment,
  processAcceptance,
  retryDealEscrowDeploy,
  updateOffer,
  updateWallet,
  uploadResult,
  upsertUserFromTelegram,
} from '../services/deals.js';
import type {
  AcceptanceRequest,
  AppealDisputeRequest,
  CreateDealRequest,
  OpenDisputeRequest,
  UpdateOfferRequest,
} from '@dontrust/shared';

const app = new Hono<{ Variables: AuthVariables }>();

app.get('/health', async (c) => {
  const archiveForums = isArchiveConfigured() ? await verifyArchiveForums() : [];
  return c.json({
    ok: true,
    mockBlockchain: config.mockBlockchain,
    tonNetwork: config.tonNetwork,
    platformWalletConfigured: isPlatformWalletConfigured(),
    platformTreasuryConfigured: isPlatformTreasuryConfigured(),
    platformOracleConfigured: isPlatformOracleConfigured(),
    escrowFactoryConfigured: isEscrowFactoryConfigured(),
    blockchainSigningConfigured: isBlockchainSigningConfigured(),
    inviteLinksEnabled: areInviteLinksEnabled(),
    botConfigured: isBotConfigured(),
    archiveConfigured: isArchiveConfigured(),
    archiveForumsVerified: archiveForums.every((f) => f.ok),
    archiveForums,
    openRouterConfigured: isOpenRouterConfigured(),
    webhookConfigured: Boolean(config.telegramWebhookBaseUrl),
    tmaUrlConfigured: Boolean(config.telegramTmaUrl),
  });
});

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
  let deal = await reconcileDealStatusWithChain(
    await getDealForUser(c.req.param('id'), userId),
  );
  deal = await ensureDealEscrowDeployed(deal);
  return c.json(await enrichDealDto(deal));
});

app.patch('/deals/:id/offer', async (c) => {
  const body = await c.req.json<UpdateOfferRequest>();
  const deal = await updateOffer(c.req.param('id'), c.get('userId'), body);
  return c.json(deal);
});

app.post('/deals/:id/deposits/customer', async (c) => {
  throw new HTTPException(410, {
    message: 'Use POST /deals/:id/deposits/customer/confirm',
  });
});

app.post('/deals/:id/deposits/customer/confirm', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as import('@dontrust/shared').DepositConfirmRequest;
  const deal = await confirmCustomerDeposit(c.req.param('id'), c.get('userId'), body);
  return c.json(deal);
});

app.post('/deals/:id/accept', async (c) => {
  const deal = await acceptDeal(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/deposits/executor', async (c) => {
  throw new HTTPException(410, {
    message: 'Use POST /deals/:id/deposits/executor/confirm',
  });
});

app.post('/deals/:id/deposits/executor/confirm', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as import('@dontrust/shared').DepositConfirmRequest;
  const deal = await confirmExecutorDeposit(c.req.param('id'), c.get('userId'), body);
  return c.json(deal);
});

app.post('/deals/:id/escrow/retry', async (c) => {
  const deal = await retryDealEscrowDeploy(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/cancel', async (c) => {
  const deal = await cancelDeal(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.post('/deals/:id/decline', async (c) => {
  const deal = await declineOffer(c.req.param('id'), c.get('userId'));
  return c.json(deal);
});

app.get('/deals/:id/messages', async (c) => {
  const messages = await listMessages(c.req.param('id'), c.get('userId'));
  return c.json(messages);
});

app.post('/deals/:id/messages', async (c) => {
  const contentType = c.req.header('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.parseBody();
    const file = form.file;
    const bodyField = form.body;
    const bodyText = typeof bodyField === 'string' ? bodyField : undefined;

    if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const message = await postMessageWithAttachment(
        c.req.param('id'),
        c.get('userId'),
        {
          buffer,
          name: file.name || 'upload',
          mimeType: file.type || 'application/octet-stream',
        },
        bodyText,
      );
      return c.json(message, 201);
    }
  }

  const body = await c.req.json<{ body: string }>();
  const message = await postMessage(c.req.param('id'), c.get('userId'), body.body);
  return c.json(message, 201);
});

app.patch('/deals/:id/messages/:messageId', async (c) => {
  const body = await c.req.json<{ body: string }>();
  const message = await editMessage(
    c.req.param('id'),
    c.req.param('messageId'),
    c.get('userId'),
    body.body,
  );
  return c.json(message);
});

app.delete('/deals/:id/messages/:messageId', async (c) => {
  const message = await deleteMessage(
    c.req.param('id'),
    c.req.param('messageId'),
    c.get('userId'),
  );
  return c.json(message);
});

app.get('/deals/:id/messages/:messageId/file', async (c) => {
  const { buffer, mimeType, name } = await getMessageAttachment(
    c.req.param('id'),
    c.req.param('messageId'),
    c.get('userId'),
  );
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(name)}"`,
    },
  });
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

app.get('/deals/:id/dispute/evidence', async (c) => {
  const evidence = await listDisputeEvidence(c.req.param('id'), c.get('userId'));
  return c.json(evidence);
});

app.post('/deals/:id/dispute/evidence', async (c) => {
  const contentType = c.req.header('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.parseBody();
    const file = form.file;
    if (file instanceof File) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const item = await addDisputeEvidence(
        c.req.param('id'),
        c.get('userId'),
        { type: 'file' },
        {
          buffer,
          name: file.name || 'evidence',
          mimeType: file.type || 'application/octet-stream',
        },
      );
      return c.json(item, 201);
    }
  }

  const body = await c.req.json<{ type: 'link'; url: string; name?: string }>();
  const item = await addDisputeEvidence(c.req.param('id'), c.get('userId'), body);
  return c.json(item, 201);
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
