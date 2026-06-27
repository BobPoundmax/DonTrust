import {
  DEFAULT_DEPOSIT_PERCENT,
  DEFAULT_GRACE_PERIOD_DAYS,
  MAX_GRACE_PERIOD_DAYS,
  type PlatformSettingsDto,
} from '@dontrust/shared';
import { HTTPException } from 'hono/http-exception';
import { config } from '../config.js';
import { prisma } from '../db.js';

export async function getPlatformDepositPercent(): Promise<number> {
  const row = await prisma.platformConfig.findUnique({ where: { id: 'default' } });
  if (row) return row.depositPercent;
  return config.depositPercentDefault || DEFAULT_DEPOSIT_PERCENT;
}

export async function getPlatformGracePeriodDays(): Promise<number> {
  const row = await prisma.platformConfig.findUnique({ where: { id: 'default' } });
  if (row) return row.gracePeriodDays;
  return config.gracePeriodDays;
}

export async function getPlatformSettings(): Promise<PlatformSettingsDto> {
  const row = await prisma.platformConfig.findUnique({ where: { id: 'default' } });
  return {
    depositPercent: row?.depositPercent ?? config.depositPercentDefault ?? DEFAULT_DEPOSIT_PERCENT,
    gracePeriodDays: row?.gracePeriodDays ?? config.gracePeriodDays,
  };
}

export async function updatePlatformSettings(input: {
  depositPercent: number;
  gracePeriodDays: number;
}): Promise<PlatformSettingsDto> {
  const { depositPercent, gracePeriodDays } = input;
  if (!Number.isInteger(depositPercent) || depositPercent < 1 || depositPercent > 100) {
    throw new HTTPException(400, { message: 'Deposit percent must be 1–100' });
  }
  if (
    !Number.isInteger(gracePeriodDays) ||
    gracePeriodDays < 1 ||
    gracePeriodDays > MAX_GRACE_PERIOD_DAYS
  ) {
    throw new HTTPException(400, {
      message: `Grace period must be 1–${MAX_GRACE_PERIOD_DAYS} days`,
    });
  }

  const row = await prisma.platformConfig.upsert({
    where: { id: 'default' },
    create: { depositPercent, gracePeriodDays },
    update: { depositPercent, gracePeriodDays },
  });

  return { depositPercent: row.depositPercent, gracePeriodDays: row.gracePeriodDays };
}

export async function ensurePlatformConfig() {
  await prisma.platformConfig.upsert({
    where: { id: 'default' },
    create: {
      depositPercent: config.depositPercentDefault || DEFAULT_DEPOSIT_PERCENT,
      gracePeriodDays: config.gracePeriodDays,
    },
    update: {},
  });
}
