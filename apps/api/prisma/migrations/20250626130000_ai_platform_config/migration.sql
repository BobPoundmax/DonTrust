-- CreateTable
CREATE TABLE "ai_platform_config" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "tier_compact_max" INTEGER NOT NULL DEFAULT 100,
    "tier_standard_max" INTEGER NOT NULL DEFAULT 10000,
    "unanimous_tolerance_percent" INTEGER NOT NULL DEFAULT 5,
    "summary_model" TEXT NOT NULL DEFAULT 'openai/gpt-5.4-nano',
    "summary_prompt" TEXT NOT NULL,
    "moderation_model" TEXT NOT NULL DEFAULT 'openai/gpt-5.4-nano',
    "moderation_prompt" TEXT NOT NULL,
    "deadline_model" TEXT NOT NULL DEFAULT 'openai/gpt-5.4-nano',
    "deadline_prompt" TEXT NOT NULL,
    "arbiter_system_prompt" TEXT NOT NULL,
    "arbiter_models" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_platform_config_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "disputes" ADD COLUMN "ai_provider_error_at" TIMESTAMP(3),
ADD COLUMN "ai_provider_error_detail" TEXT;

-- Seed defaults (prompts filled by app ensureAiPlatformConfig if row missing; insert baseline)
INSERT INTO "ai_platform_config" (
    "id",
    "summary_prompt",
    "moderation_prompt",
    "deadline_prompt",
    "arbiter_system_prompt",
    "arbiter_models",
    "updated_at"
) VALUES (
    'default',
    'Summarize this P2P deal chat in 3-5 bullet points. Focus on agreements, deadlines, deliverables, and disputes.',
    'Classify whether this chat message violates community rules. Reply JSON only: {"flagged":boolean,"reason":string|null}',
    'Detect if users agree to postpone a deal deadline. Reply JSON only: {"detected":boolean,"isoDate":string|null}',
    'You are {arbiterName}, an independent AI arbiter for Don Trust P2P escrow. Reply JSON only with refundPercent (0-100), confidence (high|medium|low), reasoning, tooComplex (boolean).',
    '{"compact":{"gaston":"openai/gpt-5.4-nano","german":"google/gemini-3.1-flash-lite","clemon":"anthropic/claude-haiku-4.5"},"standard":{"gaston":"openai/gpt-5.4","german":"google/gemini-3.5-flash","clemon":"anthropic/claude-sonnet-4.6"},"premium":{"gaston":"openai/gpt-5.5","german":"google/gemini-3.1-pro-preview","clemon":"anthropic/claude-opus-4.8"}}'::jsonb,
    CURRENT_TIMESTAMP
);
