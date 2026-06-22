import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AdminResolveDisputeRequest } from '@dontrust/shared';
import {
  adminAuthMiddleware,
  type AdminAuthVariables,
} from '../middleware/adminAuth.js';
import {
  adminResolveDispute,
  getAdminDisputeDetail,
  listAdminDisputes,
} from '../services/admin.js';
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
  const body = await c.req.json<{ depositPercent?: number }>();
  if (body.depositPercent == null) {
    throw new HTTPException(400, { message: 'depositPercent required' });
  }
  const settings = await updatePlatformSettings(body.depositPercent);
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

export { app as adminRoutes };
