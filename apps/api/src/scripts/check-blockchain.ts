import {
  config,
  isBlockchainSigningConfigured,
  isEscrowFactoryConfigured,
  isPlatformOracleConfigured,
  isPlatformWalletConfigured,
} from '../config.js';
import { createTonClient, getOracleWallet } from '../services/blockchain/tonWallet.js';
import { computeDealEscrowAddress, dealIdToOnChain } from '../services/blockchain/dealEscrowInit.js';
import { Currency } from '@dontrust/shared';

async function main() {
  console.log('Don Trust — blockchain configuration check\n');
  console.log('MOCK_BLOCKCHAIN:', config.mockBlockchain);
  console.log('TON_NETWORK:', config.tonNetwork);
  console.log('Signing configured:', isBlockchainSigningConfigured());
  console.log('Wallet mnemonic:', isPlatformWalletConfigured() ? 'ok' : 'missing');
  console.log('Oracle address:', isPlatformOracleConfigured() ? config.platformOracleAddress : 'missing');
  console.log('Factory address:', isEscrowFactoryConfigured() ? config.escrowFactoryAddress : 'missing');

  if (!isBlockchainSigningConfigured()) {
    console.log('\nReal on-chain mode is OFF. Set MOCK_BLOCKCHAIN=false and fill wallet/factory env vars.');
    process.exit(0);
  }

  const client = createTonClient();
  const wallet = await getOracleWallet();
  const balance = await client.getBalance(wallet.address);
  console.log('\nOracle wallet:', wallet.address.toString({ testOnly: config.tonNetwork === 'testnet' }));
  console.log('Balance (nano):', balance.toString());

  const sampleAddress = computeDealEscrowAddress({
    onChainDealId: dealIdToOnChain('sample-deal-id'),
    customerAddress: config.platformOracleAddress,
    executorAddress: config.platformOracleAddress,
    oracleAddress: config.platformOracleAddress,
    treasuryAddress: config.platformTreasuryAddress,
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
  console.log('1. Set ESCROW_FACTORY_ADDRESS on Render API');
  console.log('2. Fund operator wallet with testnet TON');
  console.log('3. Set MOCK_BLOCKCHAIN=false');
  console.log('4. Create deal with registered executor wallet → expect escrowContractAddress');
  console.log('5. TMA: send CustomerDeposit → confirm → deal status awaiting_executor');
  console.log('\nOK — ready for testnet smoke deploy.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
