import { isOpenRouterConfigured } from '../../config.js';
import {
  chatCompletion,
  parseJsonFromModel,
} from '../../lib/openrouter.js';
import { getAiSettings } from './config.js';

export async function summarizeChat(
  messages: { sender: string; body: string }[],
): Promise<string | null> {
  if (!isOpenRouterConfigured() || messages.length === 0) return null;

  const settings = await getAiSettings();
  const transcript = messages
    .map((m) => `${m.sender}: ${m.body}`)
    .join('\n')
    .slice(0, 12000);

  try {
    const result = await chatCompletion({
      model: settings.summaryModel,
      messages: [
        { role: 'system', content: settings.summaryPrompt },
        { role: 'user', content: transcript },
      ],
      maxTokens: 400,
      temperature: 0.3,
    });
    return result.content || null;
  } catch (err) {
    console.error('[ai/chat] summarize failed', err);
    return null;
  }
}

export async function checkModeration(body: string): Promise<{ flagged: boolean; reason?: string }> {
  const lower = body.toLowerCase();
  const keywords = [
    'идиот',
    'дурак',
    'мудак',
    'ублюд',
    'fuck',
    'shit',
    'asshole',
    'bastard',
    'сука',
    'бля',
    'хуй',
    'пидор',
    'moron',
    'stupid',
  ];
  for (const word of keywords) {
    if (lower.includes(word)) {
      return { flagged: true, reason: 'offensive language' };
    }
  }

  if (!isOpenRouterConfigured()) return { flagged: false };

  const settings = await getAiSettings();
  try {
    const result = await chatCompletion({
      model: settings.moderationModel,
      messages: [
        { role: 'system', content: settings.moderationPrompt },
        { role: 'user', content: body },
      ],
      maxTokens: 120,
      temperature: 0,
    });
    const parsed = parseJsonFromModel<{ flagged?: boolean; reason?: string | null }>(result.content);
    if (parsed?.flagged) {
      return { flagged: true, reason: parsed.reason ?? 'moderation' };
    }
  } catch (err) {
    console.error('[ai/chat] moderation failed', err);
  }

  return { flagged: false };
}

export async function detectDeadlineExtension(
  messageBody: string,
): Promise<{ detected: boolean; newDeadline?: Date }> {
  const datePatterns = [
    /(\d{4}-\d{2}-\d{2})/,
    /(\d{1,2})[./](\d{1,2})[./](\d{4})/,
    /(\d{1,2})\s+(январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-я]*\s+(\d{4})/i,
  ];

  const extensionKeywords =
    /перенос|перенес|перенести|продли|продлить|новый дедлайн|новая дата|deadline|postpone|extend/i;

  if (!extensionKeywords.test(messageBody)) {
    return { detected: false };
  }

  for (const pattern of datePatterns) {
    const match = messageBody.match(pattern);
    if (match) {
      const parsed = new Date(match[0].replace(/(\d{1,2})[./](\d{1,2})[./](\d{4})/, '$3-$2-$1'));
      if (!Number.isNaN(parsed.getTime()) && parsed > new Date()) {
        return { detected: true, newDeadline: parsed };
      }
    }
  }

  if (!isOpenRouterConfigured()) return { detected: false };

  const settings = await getAiSettings();
  try {
    const result = await chatCompletion({
      model: settings.deadlineModel,
      messages: [
        { role: 'system', content: settings.deadlinePrompt },
        { role: 'user', content: messageBody },
      ],
      maxTokens: 80,
      temperature: 0,
    });
    const parsed = parseJsonFromModel<{ detected?: boolean; isoDate?: string | null }>(result.content);
    if (parsed?.detected && parsed.isoDate) {
      const d = new Date(parsed.isoDate);
      if (!Number.isNaN(d.getTime()) && d > new Date()) {
        return { detected: true, newDeadline: d };
      }
    }
  } catch (err) {
    console.error('[ai/chat] deadline detect failed', err);
  }

  return { detected: false };
}
