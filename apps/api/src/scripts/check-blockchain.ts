import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  config,
  isBlockchainSigningConfigured,
  isEscrowFactoryConfigured,
  isPlatformOracleConfigured,
  isPlatformWalletConfigured,
} from '../config.js';
import { computeDealEscrowAddress, dealIdToOnChain } from '../services/blockchain/dealEscrowInit.js';
import { createTonClient, getOracleWallet, getPlatformWalletAddress } from '../services/blockchain/tonWallet.js';
import { Currency } from '@dontrust/shared';

async function main() {
  console.log('Don Trust — blockchain configuration check\n');
  console.log('MOCK_BLOCKCHAIN:', config.mockBlockchain);
  console.log('TON_NETWORK:', config.tonNetwork);
  console.log('Signing configured:', isBlockchainSigningConfigured());
  console.log('Wallet mnemonic:', isPlatformWalletConfigured() ? 'ok' : 'missing');
  console.log('Oracle address (env):', isPlatformOracleConfigured() ? config.platformOracleAddress : 'missing');
  console.log('Factory address:', isEscrowFactoryConfigured() ? config.escrowFactoryAddress : 'missing');

  const here = path.dirname(fileURLToPath(import.meta.url));
  const artifactPath = path.join(here, '..', 'dist', 'assets', 'EscrowFactory.compiled.json');
  const repoArtifact = path.join(here, '..', '..', '..', 'packages', 'contracts', 'build', 'EscrowFactory.compiled.json');
  console.log('DealEscrow artifact (dist):', existsSync(artifactPath) ? 'ok' : 'missing');
  console.log('DealEscrow artifact (repo):', existsSync(repoArtifact) ? 'ok' : 'missing');

  if (!isBlockchainSigningConfigured()) {
    console.log('\nReal on-chain mode is OFF. Set MOCK_BLOCKCHAIN=false and fill wallet/factory env vars.');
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

  const sampleAddress = computeDealEscrowAddress({
    onChainDealId: dealIdToOnChain('sample-deal-id'),
    customerAddress: derived,
    executorAddress: derived,
    oracleAddress: derived,
    treasuryAddress: derived,
    jettonMasterAddress: config.usdtJettonMaster,
    escrowAmountNano: 1_000_000_000n,
    depositPercent: 1,
    deadlineUnix: Math.floor(Date.now() / 1000) + 86400,
    gracePeriodSeconds: 7 * 86400,
    currency: Currency.TON,
    testnet: config.tonNetwork === 'testnet',
  });
  console.log('Sample DealEscrow address:', sampleAddress.toString({ testOnly: config.tonNetwork === 'testnet' }));
  console.log('\nSmoke-test checklist:');
  console.log('1. API build runs contracts:build and copies EscrowFactory.compiled.json to dist/assets');
  console.log('2. Fund operator wallet with testnet TON');
  console.log('3. Set MOCK_BLOCKCHAIN=false');
  console.log('4. Create deal with both wallets connected → expect escrowContractAddress');
  console.log('5. TMA: Lock escrow → TonConnect → confirm → awaiting_executor');
  console.log('\nOK — ready for testnet smoke deploy.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
