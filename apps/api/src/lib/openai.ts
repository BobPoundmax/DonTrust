import { config, isOpenAiConfigured } from '../config.js';

export async function summarizeChat(messages: { sender: string; body: string }[]): Promise<string | null> {
  if (!isOpenAiConfigured() || messages.length === 0) return null;

  const transcript = messages
    .map((m) => `${m.sender}: ${m.body}`)
    .join('\n')
    .slice(0, 12000);

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openAiApiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'Summarize this P2P deal chat in 3-5 bullet points (RU or EN matching the chat). Focus on agreements, deadlines, deliverables, and disputes.',
          },
          { role: 'user', content: transcript },
        ],
        max_tokens: 400,
        temperature: 0.3,
      }),
    });

    if (!res.ok) {
      console.error('[openai] summarize failed', res.status, await res.text());
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch (err) {
    console.error('[openai] summarize error', err);
    return null;
  }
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

  if (isOpenAiConfigured()) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content:
                'Detect if users agree to postpone a deal deadline. Reply JSON only: {"detected":boolean,"isoDate":string|null}. isoDate must be future ISO8601 or null.',
            },
            { role: 'user', content: messageBody },
          ],
          max_tokens: 80,
          temperature: 0,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = data.choices?.[0]?.message?.content?.trim();
        if (raw) {
          const json = JSON.parse(raw) as { detected?: boolean; isoDate?: string | null };
          if (json.detected && json.isoDate) {
            const d = new Date(json.isoDate);
            if (!Number.isNaN(d.getTime()) && d > new Date()) {
              return { detected: true, newDeadline: d };
            }
          }
        }
      }
    } catch (err) {
      console.error('[openai] deadline detect error', err);
    }
  }

  return { detected: false };
}

const INSULT_KEYWORDS = [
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

export async function checkModeration(body: string): Promise<{ flagged: boolean; reason?: string }> {
  const lower = body.toLowerCase();
  for (const word of INSULT_KEYWORDS) {
    if (lower.includes(word)) {
      return { flagged: true, reason: 'offensive language' };
    }
  }

  if (!isOpenAiConfigured()) return { flagged: false };

  try {
    const res = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openAiApiKey}`,
      },
      body: JSON.stringify({ input: body }),
    });

    if (!res.ok) return { flagged: false };

    const data = (await res.json()) as {
      results?: Array<{ flagged?: boolean; categories?: Record<string, boolean> }>;
    };
    const result = data.results?.[0];
    if (result?.flagged) {
      const cats = Object.entries(result.categories ?? {})
        .filter(([, v]) => v)
        .map(([k]) => k);
      return { flagged: true, reason: cats.join(', ') || 'moderation' };
    }
  } catch (err) {
    console.error('[openai] moderation error', err);
  }

  return { flagged: false };
}
