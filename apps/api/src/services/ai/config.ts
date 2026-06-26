import {
  CURATED_OPENROUTER_MODELS,
  DEFAULT_CHAT_MONITOR_MODEL,
  DEFAULT_TIER_ARBITER_MODELS,
  type AiSettingsDto,
  type ArbitrationTier,
  type TierArbiterModels,
  type UpdateAiSettingsRequest,
  isCuratedModelSlug,
} from '@dontrust/shared';
import { HTTPException } from 'hono/http-exception';
import type { Decimal } from '@prisma/client/runtime/library';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_ARBITER_SYSTEM_PROMPT,
  DEFAULT_DEADLINE_PROMPT,
  DEFAULT_MODERATION_PROMPT,
  DEFAULT_SUMMARY_PROMPT,
} from '../../defaults/ai-prompts.js';
import { prisma } from '../../db.js';

const CACHE_TTL_MS = 60_000;
let cached: { value: AiSettingsDto; expiresAt: number } | null = null;

function invalidateCache() {
  cached = null;
}

function tierModelsToJson(models: TierArbiterModels): Prisma.InputJsonValue {
  return models as unknown as Prisma.InputJsonValue;
}

function rowToDto(row: {
  tierCompactMax: number;
  tierStandardMax: number;
  unanimousTolerancePercent: number;
  summaryModel: string;
  summaryPrompt: string;
  moderationModel: string;
  moderationPrompt: string;
  deadlineModel: string;
  deadlinePrompt: string;
  arbiterSystemPrompt: string;
  arbiterModels: unknown;
  updatedAt: Date;
}): AiSettingsDto {
  return {
    tierCompactMax: row.tierCompactMax,
    tierStandardMax: row.tierStandardMax,
    unanimousTolerancePercent: row.unanimousTolerancePercent,
    summaryModel: row.summaryModel,
    summaryPrompt: row.summaryPrompt,
    moderationModel: row.moderationModel,
    moderationPrompt: row.moderationPrompt,
    deadlineModel: row.deadlineModel,
    deadlinePrompt: row.deadlinePrompt,
    arbiterSystemPrompt: row.arbiterSystemPrompt,
    arbiterModels: row.arbiterModels as TierArbiterModels,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function validateModelSlug(slug: string, field: string) {
  if (!slug.trim()) {
    throw new HTTPException(400, { message: `${field} is required` });
  }
  if (!isCuratedModelSlug(slug)) {
    throw new HTTPException(400, { message: `Unknown model slug: ${slug}` });
  }
}

function validateArbiterModels(models: TierArbiterModels) {
  for (const tier of ['compact', 'standard', 'premium'] as const) {
    validateModelSlug(models[tier].gaston, `${tier}.gaston`);
    validateModelSlug(models[tier].german, `${tier}.german`);
    validateModelSlug(models[tier].clemon, `${tier}.clemon`);
  }
}

export async function ensureAiPlatformConfig(): Promise<void> {
  await prisma.aiPlatformConfig.upsert({
    where: { id: 'default' },
    create: {
      summaryPrompt: DEFAULT_SUMMARY_PROMPT,
      moderationPrompt: DEFAULT_MODERATION_PROMPT,
      deadlinePrompt: DEFAULT_DEADLINE_PROMPT,
      arbiterSystemPrompt: DEFAULT_ARBITER_SYSTEM_PROMPT,
      arbiterModels: tierModelsToJson(DEFAULT_TIER_ARBITER_MODELS),
      summaryModel: DEFAULT_CHAT_MONITOR_MODEL,
      moderationModel: DEFAULT_CHAT_MONITOR_MODEL,
      deadlineModel: DEFAULT_CHAT_MONITOR_MODEL,
    },
    update: {},
  });
}

export async function getAiSettings(): Promise<AiSettingsDto> {
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const row = await prisma.aiPlatformConfig.findUnique({ where: { id: 'default' } });
  if (!row) {
    await ensureAiPlatformConfig();
    return getAiSettings();
  }
  const dto = rowToDto(row);
  cached = { value: dto, expiresAt: Date.now() + CACHE_TTL_MS };
  return dto;
}

export async function updateAiSettings(body: UpdateAiSettingsRequest): Promise<AiSettingsDto> {
  const current = await getAiSettings();
  const tierCompactMax = body.tierCompactMax ?? current.tierCompactMax;
  const tierStandardMax = body.tierStandardMax ?? current.tierStandardMax;

  if (tierCompactMax < 1 || tierCompactMax >= tierStandardMax) {
    throw new HTTPException(400, { message: 'Invalid tier thresholds' });
  }
  if (tierStandardMax < 100) {
    throw new HTTPException(400, { message: 'tierStandardMax must be at least 100' });
  }
  if (
    body.unanimousTolerancePercent != null &&
    (body.unanimousTolerancePercent < 0 || body.unanimousTolerancePercent > 50)
  ) {
    throw new HTTPException(400, { message: 'unanimousTolerancePercent must be 0–50' });
  }

  if (body.summaryModel) validateModelSlug(body.summaryModel, 'summaryModel');
  if (body.moderationModel) validateModelSlug(body.moderationModel, 'moderationModel');
  if (body.deadlineModel) validateModelSlug(body.deadlineModel, 'deadlineModel');
  if (body.arbiterModels) validateArbiterModels(body.arbiterModels);

  const row = await prisma.aiPlatformConfig.upsert({
    where: { id: 'default' },
    create: {
      summaryPrompt: body.summaryPrompt ?? DEFAULT_SUMMARY_PROMPT,
      moderationPrompt: body.moderationPrompt ?? DEFAULT_MODERATION_PROMPT,
      deadlinePrompt: body.deadlinePrompt ?? DEFAULT_DEADLINE_PROMPT,
      arbiterSystemPrompt: body.arbiterSystemPrompt ?? DEFAULT_ARBITER_SYSTEM_PROMPT,
      arbiterModels: tierModelsToJson(body.arbiterModels ?? DEFAULT_TIER_ARBITER_MODELS),
      summaryModel: body.summaryModel ?? DEFAULT_CHAT_MONITOR_MODEL,
      moderationModel: body.moderationModel ?? DEFAULT_CHAT_MONITOR_MODEL,
      deadlineModel: body.deadlineModel ?? DEFAULT_CHAT_MONITOR_MODEL,
      tierCompactMax: body.tierCompactMax ?? 100,
      tierStandardMax: body.tierStandardMax ?? 10000,
      unanimousTolerancePercent: body.unanimousTolerancePercent ?? 5,
    },
    update: {
      ...(body.tierCompactMax != null ? { tierCompactMax: body.tierCompactMax } : {}),
      ...(body.tierStandardMax != null ? { tierStandardMax: body.tierStandardMax } : {}),
      ...(body.unanimousTolerancePercent != null
        ? { unanimousTolerancePercent: body.unanimousTolerancePercent }
        : {}),
      ...(body.summaryModel != null ? { summaryModel: body.summaryModel } : {}),
      ...(body.summaryPrompt != null ? { summaryPrompt: body.summaryPrompt } : {}),
      ...(body.moderationModel != null ? { moderationModel: body.moderationModel } : {}),
      ...(body.moderationPrompt != null ? { moderationPrompt: body.moderationPrompt } : {}),
      ...(body.deadlineModel != null ? { deadlineModel: body.deadlineModel } : {}),
      ...(body.deadlinePrompt != null ? { deadlinePrompt: body.deadlinePrompt } : {}),
      ...(body.arbiterSystemPrompt != null ? { arbiterSystemPrompt: body.arbiterSystemPrompt } : {}),
      ...(body.arbiterModels != null
        ? { arbiterModels: tierModelsToJson(body.arbiterModels) }
        : {}),
    },
  });

  invalidateCache();
  return rowToDto(row);
}

export function resolveArbitrationTier(
  amount: Decimal,
  settings: AiSettingsDto,
): ArbitrationTier {
  const value = Number(amount.toString());
  if (value < settings.tierCompactMax) return 'compact';
  if (value < settings.tierStandardMax) return 'standard';
  return 'premium';
}

export function getCuratedModels() {
  return CURATED_OPENROUTER_MODELS;
}
