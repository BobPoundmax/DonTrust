import { DealStatus } from '@dontrust/shared';
import {
  canAccessAcceptance,
  canOpenDispute,
  graceDaysRemaining,
} from '../lib/dealRoutes.js';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const baseDeal = {
  id: '1',
  status: DealStatus.GRACE_PERIOD,
  title: 't',
  description: 'd',
  amount: '10',
  agreedAmount: null,
  currency: 'TON' as const,
  deadline: new Date(Date.now() - 86400000).toISOString(),
  depositPercent: 1,
  gracePeriodDays: 7,
  graceStartedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  escrowContractAddress: null,
  executorUsername: 'exec',
  customerId: 'c1',
  executorId: 'e1',
  resultNote: 'done',
  resultUrl: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

assert(canOpenDispute({ ...baseDeal, status: DealStatus.GRACE_PERIOD }), 'grace dispute');
assert(canOpenDispute({ ...baseDeal, status: DealStatus.AWAITING_ACCEPTANCE }), 'acceptance dispute');
assert(canAccessAcceptance(baseDeal, 'c1'), 'customer grace acceptance with result');
assert(!canAccessAcceptance({ ...baseDeal, resultNote: null }, 'c1'), 'no result blocks acceptance');

const remaining = graceDaysRemaining(baseDeal);
assert(remaining !== null && remaining >= 0 && remaining <= 7, 'grace countdown');

console.log('Grace period TMA guard checks passed.');
