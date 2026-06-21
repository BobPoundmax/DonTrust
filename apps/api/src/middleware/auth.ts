import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { prisma } from '../db.js';
import { verifyToken } from '../lib/jwt.js';

export type AuthVariables = {
  userId: string;
  telegramId: string;
};

export const authMiddleware = createMiddleware<{ Variables: AuthVariables }>(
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
      c.set('userId', user.id);
      c.set('telegramId', user.telegramId);
      await next();
    } catch {
      throw new HTTPException(401, { message: 'Invalid token' });
    }
  },
);
