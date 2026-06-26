import {
  DisputeStatus,
  type AiArbiterVerdict,
  type MockAiResult,
} from '@dontrust/shared';
import { Prisma } from '@prisma/client';
import { isOpenRouterConfigured } from '../../config.js';
import {
  OpenRouterError,
  chatCompletion,
  parseJsonFromModel,
} from '../../lib/openrouter.js';
import { prisma } from '../../db.js';
import { notifyAiResolved } from '../notifications.js';
import { getAiSettings, resolveArbitrationTier } from './config.js';

const ARBITER_KEYS = ['gaston', 'german', 'clemon'] as const;
const ARBITER_DISPLAY: Record<(typeof ARBITER_KEYS)[number], string> = {
  gaston: 'Gastón',
  german: 'Germán',
  clemon: 'Clemón',
};

interface ArbiterModelResponse {
  refundPercent?: number;
  confidence?: 'high' | 'medium' | 'low';
  reasoning?: string;
  tooComplex?: boolean;
}

function clampRefund(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function buildArbitrationUserPrompt(input: {
  title: string;
  description: string;
  amount: string;
  currency: string;
  deadline: string;
  sliderPercent: number;
  initiatorRole: string;
  reason: string | null;
  messages: string;
  evidence: string;
}): string {
  return [
    '## Deal',
    `Title: ${input.title}`,
    `Description: ${input.description}`,
    `Amount: ${input.amount} ${input.currency}`,
    `Deadline: ${input.deadline}`,
    '',
    '## Dispute',
    `Initiator role: ${input.initiatorRole}`,
    `Slider position (refund % to customer): ${input.sliderPercent}`,
    input.reason ? `Reason: ${input.reason}` : '',
    '',
    '## Chat transcript',
    input.messages || '(no messages)',
    '',
    '## Evidence',
    input.evidence || '(none)',
  ]
    .filter(Boolean)
    .join('\n');
}

async function callSingleArbiter(
  arbiterKey: (typeof ARBITER_KEYS)[number],
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<AiArbiterVerdict> {
  const name = ARBITER_DISPLAY[arbiterKey];
  const result = await chatCompletion({
    model,
    messages: [
      { role: 'system', content: systemPrompt.replaceAll('{arbiterName}', name) },
      { role: 'user', content: userPrompt },
    ],
    maxTokens: 600,
    temperature: 0.2,
  });

  const parsed = parseJsonFromModel<ArbiterModelResponse>(result.content);
  if (!parsed || typeof parsed.refundPercent !== 'number') {
    throw new OpenRouterError(`Invalid arbiter JSON from ${name}`, 502);
  }

  return {
    name,
    refundPercent: clampRefund(parsed.refundPercent),
    confidence: parsed.confidence,
    tooComplex: Boolean(parsed.tooComplex),
    reasoning: parsed.reasoning,
    model,
  };
}

function aggregateVerdicts(
  arbiters: AiArbiterVerdict[],
  tolerance: number,
): { unanimous: boolean; refundPercent: number; escalatedReason?: string } {
  if (arbiters.some((a) => a.tooComplex)) {
    return {
      unanimous: false,
      refundPercent: arbiters[0]?.refundPercent ?? 0,
      escalatedReason: 'One or more arbiters marked the case as too complex',
    };
  }

  const percents = arbiters.map((a) => a.refundPercent);
  const min = Math.min(...percents);
  const max = Math.max(...percents);
  if (max - min > tolerance) {
    const median = [...percents].sort((a, b) => a - b)[Math.floor(percents.length / 2)] ?? min;
    return {
      unanimous: false,
      refundPercent: median,
      escalatedReason: `Arbiters disagreed (spread ${max - min}% > tolerance ${tolerance}%)`,
    };
  }

  const avg = Math.round(percents.reduce((s, p) => s + p, 0) / percents.length);
  return { unanimous: true, refundPercent: avg };
}

export async function runArbitration(dealId: string): Promise<void> {
  if (!isOpenRouterConfigured()) {
    await markProviderError(dealId, 'OPENROUTER_API_KEY not configured');
    return;
  }

  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: {
      customer: true,
      executor: true,
      dispute: { include: { evidence: true } },
      messages: {
        where: { deletedAt: null },
        include: { sender: true },
        orderBy: { createdAt: 'asc' },
        take: 200,
      },
    },
  });

  if (!deal?.dispute || deal.status !== 'disputed') return;
  if (deal.dispute.status !== DisputeStatus.AI_PENDING) return;
  if (deal.dispute.mockAiResult) return;

  const settings = await getAiSettings();
  const tier = resolveArbitrationTier(deal.amount, settings);
  const models = settings.arbiterModels[tier];

  const initiatorRole =
    deal.dispute.initiatorId === deal.customerId ? 'customer' : 'executor';

  const userPrompt = buildArbitrationUserPrompt({
    title: deal.title,
    description: deal.description,
    amount: deal.amount.toString(),
    currency: deal.currency,
    deadline: deal.deadline.toISOString(),
    sliderPercent: deal.dispute.sliderPercent,
    initiatorRole,
    reason: deal.dispute.reason,
    messages: deal.messages
      .map((m) => {
        const sender = m.sender.username ?? m.senderId;
        const body =
          m.body ?? (m.attachmentName ? `[${m.attachmentType}: ${m.attachmentName}]` : '');
        return `${sender}: ${body}`;
      })
      .join('\n')
      .slice(0, 30000),
    evidence: deal.dispute.evidence
      .map((e) => (e.type === 'link' ? `Link: ${e.url} (${e.name ?? ''})` : `File: ${e.name ?? 'upload'}`))
      .join('\n'),
  });

  let arbiters: AiArbiterVerdict[];
  try {
    arbiters = await Promise.all(
      ARBITER_KEYS.map((key) =>
        callSingleArbiter(key, models[key], settings.arbiterSystemPrompt, userPrompt),
      ),
    );
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Arbitration failed';
    await markProviderError(dealId, detail);
    return;
  }

  const { unanimous, refundPercent, escalatedReason } = aggregateVerdicts(
    arbiters,
    settings.unanimousTolerancePercent,
  );

  const summary = unanimous
    ? `Unanimous AI decision (${tier} tier): ${refundPercent}% refund to customer.`
    : `AI arbiters could not reach unanimous agreement (${tier} tier). Escalated to admin.`;

  const aiResult: MockAiResult = {
    unanimous,
    refundPercent,
    summary,
    tier,
    escalatedReason,
    arbiters,
  };

  if (unanimous) {
    await prisma.dispute.update({
      where: { dealId },
      data: {
        mockAiResult: aiResult as unknown as Prisma.InputJsonValue,
        aiProviderErrorAt: null,
        aiProviderErrorDetail: null,
      },
    });
    void notifyAiResolved(deal, summary).catch((e) => console.error('[notify] ai resolved', e));
    return;
  }

  await prisma.dispute.update({
    where: { dealId },
    data: {
      status: DisputeStatus.ADMIN_PENDING,
      mockAiResult: aiResult as unknown as Prisma.InputJsonValue,
      aiProviderErrorAt: null,
      aiProviderErrorDetail: null,
    },
  });
}

async function markProviderError(dealId: string, detail: string): Promise<void> {
  await prisma.dispute.updateMany({
    where: { dealId, status: DisputeStatus.AI_PENDING, mockAiResult: { equals: Prisma.DbNull } },
    data: {
      aiProviderErrorAt: new Date(),
      aiProviderErrorDetail: detail.slice(0, 4000),
    },
  });
}

export async function retryArbitrationForDeal(dealId: string): Promise<void> {
  await prisma.dispute.updateMany({
    where: { dealId },
    data: { aiProviderErrorAt: null, aiProviderErrorDetail: null },
  });
  await runArbitration(dealId);
}
export function scheduleArbitration(dealId: string): void {
  void runArbitration(dealId).catch((err) =>
    console.error('[arbitration] failed', dealId, err),
  );
}

export async function retryStuckArbitrations(): Promise<number> {
  const health = isOpenRouterConfigured();
  if (!health) return 0;

  const stuck = await prisma.dispute.findMany({
    where: {
      status: DisputeStatus.AI_PENDING,
      aiProviderErrorAt: { not: null },
      mockAiResult: { equals: Prisma.DbNull },
    },
    select: { dealId: true },
  });

  for (const row of stuck) {
    await prisma.dispute.update({
      where: { dealId: row.dealId },
      data: { aiProviderErrorAt: null, aiProviderErrorDetail: null },
    });
    await runArbitration(row.dealId);
  }

  return stuck.length;
}
