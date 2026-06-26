import { processArchiveRetention } from '../services/archive.js';

const INTERVAL_MS = 3_600_000;

export function startArchiveRetentionCron() {
  const tick = async () => {
    try {
      const deleted = await processArchiveRetention();
      if (deleted > 0) console.log('[archive-retention]', { deleted });
    } catch (err) {
      console.error('[archive-retention] error', err);
    }
  };

  void tick();
  setInterval(tick, INTERVAL_MS);
}
