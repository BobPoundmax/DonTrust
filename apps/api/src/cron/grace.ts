import { processGracePeriodTransitions } from '../services/deals.js';

const INTERVAL_MS = 60_000;

export function startGraceCron() {
  const tick = async () => {
    try {
      const result = await processGracePeriodTransitions();
      if (result.graceStarted > 0 || result.autoReleased > 0) {
        console.log('[grace-cron]', result);
      }
    } catch (err) {
      console.error('[grace-cron] error', err);
    }
  };

  void tick();
  setInterval(tick, INTERVAL_MS);
}
