import type { DealDto } from '@dontrust/shared';

function parseAmount(value: string): number | null {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function formatAmount(n: number): string {
  return n % 1 === 0 ? String(n) : n.toFixed(2);
}

export function paymentPercent(deal: DealDto): number | null {
  if (!deal.agreedAmount) return null;
  const agreed = parseAmount(deal.agreedAmount);
  const total = parseAmount(deal.amount);
  if (agreed === null || total === null || total <= 0) return null;
  return Math.round((agreed / total) * 100);
}

export function refundToCustomer(deal: DealDto): string | null {
  if (!deal.agreedAmount) return null;
  const agreed = parseAmount(deal.agreedAmount);
  const total = parseAmount(deal.amount);
  if (agreed === null || total === null) return null;
  const refund = total - agreed;
  if (refund <= 0) return null;
  return formatAmount(refund);
}

export function renegotiationWarning(deal: DealDto): string | null {
  const pct = paymentPercent(deal);
  const refund = refundToCustomer(deal);
  if (pct === null || !deal.agreedAmount || refund === null) return null;
  return `If you agree, you will receive only ${pct}% (${deal.agreedAmount} ${deal.currency}). The remaining ${refund} ${deal.currency} will be refunded to the customer.`;
}
