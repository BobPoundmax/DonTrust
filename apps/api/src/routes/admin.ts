import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AdminResolveDisputeRequest, UpdateAiSettingsRequest } from '@dontrust/shared';
import {
  adminAuthMiddleware,
  type AdminAuthVariables,
} from '../middleware/adminAuth.js';
import { isOpenRouterConfigured } from '../config.js';
import { getLastOpenRouterHealth, healthCheckOpenRouter } from '../lib/openrouter.js';
import {
  adminResolveDispute,
  getAdminDisputeDetail,
  listAdminDisputes,
  listAiStuckDisputes,
} from '../services/admin.js';
import { runArbitration, retryArbitrationForDeal, retryStuckArbitrations } from '../services/ai/arbitration.js';
import {
  getAiSettings,
  getCuratedModels,
  updateAiSettings,
} from '../services/ai/config.js';
import {
  getPlatformSettings,
  updatePlatformSettings,
} from '../services/platform.js';

const app = new Hono<{ Variables: AdminAuthVariables }>();

app.use('/admin', adminAuthMiddleware);
app.use('/admin/*', adminAuthMiddleware);

app.get('/admin/settings', async (c) => {
  const settings = await getPlatformSettings();
  return c.json(settings);
});

app.patch('/admin/settings', async (c) => {
  const body = await c.req.json<{ depositPercent?: number; gracePeriodDays?: number }>();
  if (body.depositPercent == null || body.gracePeriodDays == null) {
    throw new HTTPException(400, { message: 'depositPercent and gracePeriodDays required' });
  }
  const settings = await updatePlatformSettings({
    depositPercent: body.depositPercent,
    gracePeriodDays: body.gracePeriodDays,
  });
  return c.json(settings);
});

app.get('/admin/disputes', async (c) => {
  const disputes = await listAdminDisputes();
  return c.json(disputes);
});

app.get('/admin/disputes/:dealId', async (c) => {
  const detail = await getAdminDisputeDetail(c.req.param('dealId'));
  return c.json(detail);
});

app.post('/admin/disputes/:dealId/resolve', async (c) => {
  const body = await c.req.json<AdminResolveDisputeRequest>();
  if (body.refundPercent == null) {
    throw new HTTPException(400, { message: 'refundPercent required' });
  }
  const result = await adminResolveDispute(
    c.req.param('dealId'),
    c.get('userId'),
    body.refundPercent,
  );
  return c.json(result);
});

app.get('/admin/ai-settings', async (c) => {
  const settings = await getAiSettings();
  return c.json({ settings, curatedModels: getCuratedModels() });
});

app.patch('/admin/ai-settings', async (c) => {
  const body = await c.req.json<UpdateAiSettingsRequest>();
  const settings = await updateAiSettings(body);
  return c.json({ settings, curatedModels: getCuratedModels() });
});

app.get('/admin/ai-status', async (c) => {
  const configured = isOpenRouterConfigured();
  if (!configured) {
    return c.json({
      configured: false,
      healthy: false,
      lastCheckedAt: null,
      lastError: 'OPENROUTER_API_KEY not set',
    });
  }
  const last = getLastOpenRouterHealth();
  if (last && Date.now() - last.checkedAt.getTime() < 60_000) {
    return c.json({
      configured: true,
      healthy: last.ok,
      lastCheckedAt: last.checkedAt.toISOString(),
      lastError: last.error,
    });
  }
  const result = await healthCheckOpenRouter();
  const checked = getLastOpenRouterHealth();
  return c.json({
    configured: true,
    healthy: result.ok,
    lastCheckedAt: checked?.checkedAt.toISOString() ?? new Date().toISOString(),
    lastError: result.error,
  });
});

app.get('/admin/disputes-ai-stuck', async (c) => {
  const items = await listAiStuckDisputes();
  return c.json(items);
});

app.post('/admin/disputes/:dealId/retry-ai', async (c) => {
  await retryArbitrationForDeal(c.req.param('dealId'));
  return c.json({ ok: true });
});

app.post('/admin/ai-retry-stuck', async (c) => {
  const count = await retryStuckArbitrations();
  return c.json({ retried: count });
});

export { app as adminRoutes };
