import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  config,
  isBlockchainSigningConfigured,
  isPlatformWalletConfigured,
} from '../../config.js';
import { getPlatformWalletAddress } from './tonWallet.js';

export async function validateBlockchainStartup(): Promise<void> {
  if (config.mockBlockchain || !isBlockchainSigningConfigured()) return;

  const here = path.dirname(fileURLToPath(import.meta.url));
  const artifactPath = path.join(here, '..', '..', 'assets', 'EscrowFactory.compiled.json');
  if (!existsSync(artifactPath)) {
    console.error(
      '[startup] DealEscrow artifact missing at',
      artifactPath,
      '— per-deal escrow deploy will fail until contracts:build runs in API build.',
    );
  }

  if (!config.toncenterApiKey) {
    console.warn(
      '[startup] TONCENTER_API_KEY is not set — Toncenter free tier rate limits may block escrow deploy.',
    );
  }

  if (!isPlatformWalletConfigured()) return;

  try {
    const derived = await getPlatformWalletAddress();
    if (config.platformOracleAddress && config.platformOracleAddress !== derived) {
      console.warn(
        `[startup] PLATFORM_ORACLE_ADDRESS (${config.platformOracleAddress}) differs from W5 wallet (${derived}); deploy uses W5.`,
      );
    }
    if (config.platformTreasuryAddress && config.platformTreasuryAddress !== derived) {
      console.warn(
        `[startup] PLATFORM_TREASURY_ADDRESS (${config.platformTreasuryAddress}) differs from W5 wallet (${derived}); deploy uses W5.`,
      );
    }
  } catch (err) {
    console.error('[startup] platform wallet validation failed', err);
  }
}
