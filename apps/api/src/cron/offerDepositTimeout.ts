import { processOfferDepositTimeouts } from '../services/offerDepositTimeout.js';

const INTERVAL_MS = 300_000;

export function startOfferDepositTimeoutCron() {
  const tick = async () => {
    try {
      const expired = await processOfferDepositTimeouts();
      if (expired > 0) console.log('[offer-deposit-timeout]', { expired });
    } catch (err) {
      console.error('[offer-deposit-timeout] error', err);
    }
  };

  void tick();
  setInterval(tick, INTERVAL_MS);
}
