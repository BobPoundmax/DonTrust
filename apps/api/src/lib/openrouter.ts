import { getDefaultPlannedModelSlugs } from '@dontrust/shared';
import { config, isOpenRouterConfigured } from '../config.js';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

const OPENROUTER_HEADERS = {
  'Content-Type': 'application/json',
  Authorization: '',
  'HTTP-Referer': 'https://dontrust.app',
  'X-Title': 'Don Trust',
} as const;

function openRouterHeaders(): Record<string, string> {
  return {
    ...OPENROUTER_HEADERS,
    Authorization: `Bearer ${config.openRouterApiKey}`,
  };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionOptions {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
}

export interface ChatCompletionResult {
  content: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
  };
}

export class OpenRouterError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

export async function chatCompletion(
  options: ChatCompletionOptions,
): Promise<ChatCompletionResult> {
  if (!isOpenRouterConfigured()) {
    throw new OpenRouterError('OpenRouter API key is not configured', 503);
  }

  const started = Date.now();
  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: 'POST',
    headers: openRouterHeaders(),
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      max_tokens: options.maxTokens ?? 1024,
      temperature: options.temperature ?? 0.2,
    }),
  });

  const latencyMs = Date.now() - started;

  if (!res.ok) {
    const text = await res.text();
    console.error('[openrouter] chat failed', options.model, res.status, latencyMs, text.slice(0, 200));
    throw new OpenRouterError(text || res.statusText, res.status);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const content = data.choices?.[0]?.message?.content?.trim() ?? '';
  console.log('[openrouter] chat ok', options.model, latencyMs, 'ms', {
    in: data.usage?.prompt_tokens,
    out: data.usage?.completion_tokens,
  });

  return {
    content,
    usage: data.usage
      ? {
          promptTokens: data.usage.prompt_tokens ?? 0,
          completionTokens: data.usage.completion_tokens ?? 0,
        }
      : undefined,
  };
}

export interface OpenRouterAuthInfo {
  label: string | null;
  usage: number | null;
  limit: number | null;
  isFreeTier: boolean | null;
}

export interface ModelProbeResult {
  model: string;
  ok: boolean;
  latencyMs: number;
  error: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface OpenRouterCheckReport {
  keyConfigured: boolean;
  keyValid: boolean;
  auth: OpenRouterAuthInfo | null;
  authError: string | null;
  models: ModelProbeResult[];
}

let lastHealth: { ok: boolean; checkedAt: Date; error: string | null } | null = null;

export function getLastOpenRouterHealth() {
  return lastHealth;
}

export async function checkOpenRouterAuth(): Promise<{
  ok: boolean;
  auth: OpenRouterAuthInfo | null;
  error: string | null;
}> {
  if (!isOpenRouterConfigured()) {
    return { ok: false, auth: null, error: 'OPENROUTER_API_KEY not set' };
  }

  const started = Date.now();
  const res = await fetch(`${OPENROUTER_BASE}/auth/key`, {
    headers: openRouterHeaders(),
  });
  const latencyMs = Date.now() - started;

  if (!res.ok) {
    const text = await res.text();
    const error = text || res.statusText;
    console.error('[openrouter] auth/key failed', res.status, latencyMs, 'ms', error.slice(0, 200));
    return { ok: false, auth: null, error };
  }

  const payload = (await res.json()) as {
    data?: {
      label?: string;
      usage?: number;
      limit?: number | null;
      is_free_tier?: boolean;
    };
  };

  const data = payload.data;
  console.log('[openrouter] auth/key ok', latencyMs, 'ms', {
    label: data?.label,
    usage: data?.usage,
    limit: data?.limit,
  });

  return {
    ok: true,
    auth: {
      label: data?.label ?? null,
      usage: data?.usage ?? null,
      limit: data?.limit ?? null,
      isFreeTier: data?.is_free_tier ?? null,
    },
    error: null,
  };
}

export async function probeOpenRouterModel(model: string): Promise<ModelProbeResult> {
  const started = Date.now();
  try {
    const result = await chatCompletion({
      model,
      messages: [{ role: 'user', content: '1' }],
      maxTokens: 16,
      temperature: 0,
    });
    return {
      model,
      ok: true,
      latencyMs: Date.now() - started,
      error: null,
      promptTokens: result.usage?.promptTokens ?? null,
      completionTokens: result.usage?.completionTokens ?? null,
    };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    return {
      model,
      ok: false,
      latencyMs: Date.now() - started,
      error,
      promptTokens: null,
      completionTokens: null,
    };
  }
}

export async function runOpenRouterCheck(
  models: string[] = getDefaultPlannedModelSlugs(),
): Promise<OpenRouterCheckReport> {
  const keyConfigured = isOpenRouterConfigured();
  if (!keyConfigured) {
    return {
      keyConfigured: false,
      keyValid: false,
      auth: null,
      authError: 'OPENROUTER_API_KEY not set',
      models: [],
    };
  }

  const authResult = await checkOpenRouterAuth();
  const modelsOut: ModelProbeResult[] = [];

  if (authResult.ok) {
    for (const model of models) {
      modelsOut.push(await probeOpenRouterModel(model));
    }
  }

  return {
    keyConfigured: true,
    keyValid: authResult.ok,
    auth: authResult.auth,
    authError: authResult.error,
    models: modelsOut,
  };
}

export async function healthCheckOpenRouter(): Promise<{ ok: boolean; error: string | null }> {
  if (!isOpenRouterConfigured()) {
    lastHealth = { ok: false, checkedAt: new Date(), error: 'OPENROUTER_API_KEY not set' };
    return { ok: false, error: lastHealth.error };
  }

  try {
    const auth = await checkOpenRouterAuth();
    if (!auth.ok) {
      lastHealth = { ok: false, checkedAt: new Date(), error: auth.error };
      return { ok: false, error: auth.error };
    }

    const probe = await probeOpenRouterModel('openai/gpt-5.4-nano');
    if (!probe.ok) {
      lastHealth = { ok: false, checkedAt: new Date(), error: probe.error };
      return { ok: false, error: probe.error };
    }

    lastHealth = { ok: true, checkedAt: new Date(), error: null };
    return { ok: true, error: null };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    lastHealth = { ok: false, checkedAt: new Date(), error };
    return { ok: false, error };
  }
}

export function parseJsonFromModel<T>(raw: string): T | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return null;
  }
}
