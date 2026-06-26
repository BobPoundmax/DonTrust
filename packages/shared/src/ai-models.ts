export const ARBITER_NAMES = ['Gastón', 'Germán', 'Clemón'] as const;
export type ArbiterName = (typeof ARBITER_NAMES)[number];

export const ARBITRATION_TIERS = ['compact', 'standard', 'premium'] as const;
export type ArbitrationTier = (typeof ARBITRATION_TIERS)[number];

export interface ArbiterModelMap {
  gaston: string;
  german: string;
  clemon: string;
}

export interface TierArbiterModels {
  compact: ArbiterModelMap;
  standard: ArbiterModelMap;
  premium: ArbiterModelMap;
}

export interface CuratedModelOption {
  slug: string;
  label: string;
  provider: 'openai' | 'google' | 'anthropic';
}

export const CURATED_OPENROUTER_MODELS: CuratedModelOption[] = [
  { slug: 'openai/gpt-5.4-nano', label: 'GPT-5.4 Nano', provider: 'openai' },
  { slug: 'openai/gpt-5.4-mini', label: 'GPT-5.4 Mini', provider: 'openai' },
  { slug: 'openai/gpt-5.4', label: 'GPT-5.4', provider: 'openai' },
  { slug: 'openai/gpt-5.5', label: 'GPT-5.5', provider: 'openai' },
  { slug: 'openai/gpt-4o-mini', label: 'GPT-4o Mini', provider: 'openai' },
  { slug: 'google/gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite', provider: 'google' },
  { slug: 'google/gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', provider: 'google' },
  { slug: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', provider: 'google' },
  { slug: 'google/gemini-3.5-flash', label: 'Gemini 3.5 Flash', provider: 'google' },
  { slug: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro', provider: 'google' },
  { slug: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview', provider: 'google' },
  { slug: 'anthropic/claude-haiku-4.5', label: 'Claude Haiku 4.5', provider: 'anthropic' },
  { slug: 'anthropic/claude-3-haiku', label: 'Claude 3 Haiku', provider: 'anthropic' },
  { slug: 'anthropic/claude-sonnet-4.6', label: 'Claude Sonnet 4.6', provider: 'anthropic' },
  { slug: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5', provider: 'anthropic' },
  { slug: 'anthropic/claude-opus-4.8', label: 'Claude Opus 4.8', provider: 'anthropic' },
  { slug: 'anthropic/claude-opus-4.6', label: 'Claude Opus 4.6', provider: 'anthropic' },
];

export const DEFAULT_TIER_ARBITER_MODELS: TierArbiterModels = {
  compact: {
    gaston: 'openai/gpt-5.4-nano',
    german: 'google/gemini-3.1-flash-lite',
    clemon: 'anthropic/claude-haiku-4.5',
  },
  standard: {
    gaston: 'openai/gpt-5.4',
    german: 'google/gemini-3.5-flash',
    clemon: 'anthropic/claude-sonnet-4.6',
  },
  premium: {
    gaston: 'openai/gpt-5.5',
    german: 'google/gemini-3.1-pro-preview',
    clemon: 'anthropic/claude-opus-4.8',
  },
};

export const DEFAULT_CHAT_MONITOR_MODEL = 'openai/gpt-5.4-nano';

export function isCuratedModelSlug(slug: string): boolean {
  return CURATED_OPENROUTER_MODELS.some((m) => m.slug === slug);
}

/** Unique default models used for chat monitoring and tiered arbitration. */
export function getDefaultPlannedModelSlugs(): string[] {
  const slugs = new Set<string>([DEFAULT_CHAT_MONITOR_MODEL]);
  for (const tier of ARBITRATION_TIERS) {
    const map = DEFAULT_TIER_ARBITER_MODELS[tier];
    slugs.add(map.gaston);
    slugs.add(map.german);
    slugs.add(map.clemon);
  }
  return [...slugs];
}
