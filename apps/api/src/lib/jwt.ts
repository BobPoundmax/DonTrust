import { SignJWT, jwtVerify } from 'jose';
import { config } from '../config.js';

const secret = new TextEncoder().encode(config.jwtSecret);

export interface JwtPayload {
  sub: string;
  telegramId: string;
}

export async function signToken(payload: JwtPayload): Promise<string> {
  return new SignJWT({ telegramId: payload.telegramId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(secret);
}

export async function verifyToken(token: string): Promise<JwtPayload> {
  const { payload } = await jwtVerify(token, secret);
  const sub = payload.sub;
  const telegramId = payload.telegramId;
  if (typeof sub !== 'string' || typeof telegramId !== 'string') {
    throw new Error('Invalid token payload');
  }
  return { sub, telegramId };
}
