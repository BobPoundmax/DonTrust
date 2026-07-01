import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  config,
  isBlockchainSigningConfigured,
  isEscrowVaultConfigured,
  isPlatformOracleConfigured,
  isPlatformWalletConfigured,
} from '../config.js';
import { createTonClient, getOracleWallet, getPlatformWalletAddress } from '../services/blockchain/tonWallet.js';
import { dealIdToOnChain } from '../services/blockchain/vaultMessages.js';
import { isVaultContractActive, resolveEscrowVaultAddress } from '../services/blockchain/vaultState.js';

async function main() {
  console.log('Don Trust — blockchain configuration check\n');
  console.log('MOCK_BLOCKCHAIN:', config.mockBlockchain);
  console.log('TON_NETWORK:', config.tonNetwork);
  console.log('Signing configured:', isBlockchainSigningConfigured());
  console.log('Wallet mnemonic:', isPlatformWalletConfigured() ? 'ok' : 'missing');
  console.log('Oracle address (env):', isPlatformOracleConfigured() ? config.platformOracleAddress : 'missing');
  console.log('EscrowVault address:', isEscrowVaultConfigured() ? config.escrowVaultAddress : 'missing');

  const here = path.dirname(fileURLToPath(import.meta.url));
  const artifactPath = path.join(here, '..', 'dist', 'assets', 'EscrowVault.compiled.json');
  const repoArtifact = path.join(here, '..', '..', '..', 'packages', 'contracts', 'build', 'EscrowVault.compiled.json');
  console.log('EscrowVault artifact (dist):', existsSync(artifactPath) ? 'ok' : 'missing');
  console.log('EscrowVault artifact (repo):', existsSync(repoArtifact) ? 'ok' : 'missing');

  if (!isBlockchainSigningConfigured()) {
    console.log('\nReal on-chain mode is OFF. Set MOCK_BLOCKCHAIN=false and fill wallet/vault env vars.');
    process.exit(0);
  }

  const client = createTonClient();
  const wallet = await getOracleWallet();
  const derived = await getPlatformWalletAddress();
  const balance = await client.getBalance(wallet.address);
  console.log('\nOracle wallet (W5):', derived);
  console.log('Balance (nano):', balance.toString());

  if (config.platformOracleAddress && config.platformOracleAddress !== derived) {
    console.warn('WARN: PLATFORM_ORACLE_ADDRESS env differs from W5 wallet (deploy uses W5)');
  }
  if (config.platformTreasuryAddress && config.platformTreasuryAddress !== derived) {
    console.warn('WARN: PLATFORM_TREASURY_ADDRESS env differs from W5 wallet (deploy uses W5)');
  }

  const vaultAddress = resolveEscrowVaultAddress();
  console.log('EscrowVault active:', vaultAddress ? await isVaultContractActive(vaultAddress) : false);
  console.log('Sample on-chain dealId:', dealIdToOnChain('sample-deal-id').toString());
  console.log('\nSmoke-test checklist:');
  console.log('1. API build runs contracts:build and copies EscrowVault.compiled.json to dist/assets');
  console.log('2. Fund operator wallet with testnet TON');
  console.log('3. Set MOCK_BLOCKCHAIN=false');
  console.log('4. Create deal with both wallets connected → expect escrowContractAddress = ESCROW_VAULT_ADDRESS');
  console.log('5. TMA: Lock escrow → TonConnect → confirm → awaiting_executor');
  console.log('\nOK — ready for testnet smoke deploy.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
