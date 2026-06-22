import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { isAdminTelegramId } from '../config.js';
import { prisma } from '../db.js';
import { verifyToken } from '../lib/jwt.js';

export type AdminAuthVariables = {
  userId: string;
  telegramId: string;
};

export const adminAuthMiddleware = createMiddleware<{ Variables: AdminAuthVariables }>(
  async (c, next) => {
    const header = c.req.header('Authorization');
    if (!header?.startsWith('Bearer ')) {
      throw new HTTPException(401, { message: 'Missing authorization' });
    }

    const token = header.slice(7);
    try {
      const payload = await verifyToken(token);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user) throw new HTTPException(401, { message: 'User not found' });
      if (!isAdminTelegramId(user.telegramId)) {
        throw new HTTPException(403, { message: 'Admin access denied' });
      }
      c.set('userId', user.id);
      c.set('telegramId', user.telegramId);
      await next();
    } catch (err) {
      if (err instanceof HTTPException) throw err;
      throw new HTTPException(401, { message: 'Invalid token' });
    }
  },
);
