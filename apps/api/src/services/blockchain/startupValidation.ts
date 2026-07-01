import {
  config,
  isBlockchainSigningConfigured,
  isEscrowVaultConfigured,
  isPlatformWalletConfigured,
} from '../../config.js';
import { isVaultContractActive, resolveEscrowVaultAddress } from './vaultState.js';
import { getPlatformWalletAddress } from './tonWallet.js';

export async function validateBlockchainStartup(): Promise<void> {
  if (config.mockBlockchain || !isBlockchainSigningConfigured()) return;

  const vaultAddress = resolveEscrowVaultAddress();
  if (!isEscrowVaultConfigured() || !vaultAddress) {
    console.error(
      '[startup] ESCROW_VAULT_ADDRESS is not configured — on-chain escrow will fail until vault is deployed.',
    );
    return;
  }

  try {
    const active = await isVaultContractActive(vaultAddress);
    if (!active) {
      console.warn('[startup] EscrowVault address is set but contract is not active on chain yet:', vaultAddress);
    }
  } catch (err) {
    console.error('[startup] EscrowVault validation failed', err);
  }

  if (!config.toncenterApiKey) {
    console.warn(
      '[startup] TONCENTER_API_KEY is not set — Toncenter free tier rate limits may block vault reads.',
    );
  }

  if (!isPlatformWalletConfigured()) return;

  try {
    const derived = await getPlatformWalletAddress();
    if (config.platformOracleAddress && config.platformOracleAddress !== derived) {
      console.warn(
        `[startup] PLATFORM_ORACLE_ADDRESS (${config.platformOracleAddress}) differs from W5 wallet (${derived}); oracle txs use W5.`,
      );
    }
    if (config.platformTreasuryAddress && config.platformTreasuryAddress !== derived) {
      console.warn(
        `[startup] PLATFORM_TREASURY_ADDRESS (${config.platformTreasuryAddress}) differs from W5 wallet (${derived}).`,
      );
    }
  } catch (err) {
    console.error('[startup] platform wallet validation failed', err);
  }
}
