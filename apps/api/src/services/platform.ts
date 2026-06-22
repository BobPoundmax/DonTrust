import { DEFAULT_DEPOSIT_PERCENT, type PlatformSettingsDto } from '@dontrust/shared';
import { HTTPException } from 'hono/http-exception';
import { config } from '../config.js';
import { prisma } from '../db.js';

export async function getPlatformDepositPercent(): Promise<number> {
  const row = await prisma.platformConfig.findUnique({ where: { id: 'default' } });
  if (row) return row.depositPercent;
  return config.depositPercentDefault || DEFAULT_DEPOSIT_PERCENT;
}

export async function getPlatformSettings(): Promise<PlatformSettingsDto> {
  return { depositPercent: await getPlatformDepositPercent() };
}

export async function updatePlatformSettings(
  depositPercent: number,
): Promise<PlatformSettingsDto> {
  if (!Number.isInteger(depositPercent) || depositPercent < 1 || depositPercent > 100) {
    throw new HTTPException(400, { message: 'Deposit percent must be 1–100' });
  }

  const row = await prisma.platformConfig.upsert({
    where: { id: 'default' },
    create: { depositPercent },
    update: { depositPercent },
  });

  return { depositPercent: row.depositPercent };
}

export async function ensurePlatformConfig() {
  await prisma.platformConfig.upsert({
    where: { id: 'default' },
    create: { depositPercent: config.depositPercentDefault || DEFAULT_DEPOSIT_PERCENT },
    update: {},
  });
}
