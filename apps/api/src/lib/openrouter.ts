import { config, isOpenRouterConfigured } from '../config.js';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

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
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openRouterApiKey}`,
      'HTTP-Referer': 'https://dontrust.app',
      'X-Title': 'Don Trust',
    },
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

let lastHealth: { ok: boolean; checkedAt: Date; error: string | null } | null = null;

export function getLastOpenRouterHealth() {
  return lastHealth;
}

export async function healthCheckOpenRouter(): Promise<{ ok: boolean; error: string | null }> {
  if (!isOpenRouterConfigured()) {
    lastHealth = { ok: false, checkedAt: new Date(), error: 'OPENROUTER_API_KEY not set' };
    return { ok: false, error: lastHealth.error };
  }

  try {
    await chatCompletion({
      model: 'openai/gpt-5.4-nano',
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 5,
      temperature: 0,
    });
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
