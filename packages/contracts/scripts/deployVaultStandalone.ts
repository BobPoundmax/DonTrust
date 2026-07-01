import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Address, internal, SendMode, toNano } from '@ton/core';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { WalletContractV5R1 } from '@ton/ton';
import { EscrowVault } from '../build/EscrowVault/EscrowVault_EscrowVault';
import { loadRootEnv, writeDeployment } from './loadEnv';
import { loadPlatformSecretsFromRender } from './loadRenderSecrets';
import { createTonClient, fetchTestnetBalanceNano, withTonRetry } from './tonClient';

const DEFAULT_GRACE_SECONDS = 7n * 86400n;
const TESTNET_USDT_JETTON_MASTER = 'kQD0GKBM8ZbryVk2aESmzfU6b9b_8era_IkvBSELujFZPsyy';

/** Telegram DeFi Wallet uses Wallet V5 (W5), not V4. */
function platformWalletFromMnemonic(publicKey: Buffer) {
  return WalletContractV5R1.create({ publicKey });
}

function existingDeployment(network: string): Record<string, string> {
  const path = resolve(__dirname, `../deployments/${network}.json`);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

async function main(): Promise<void> {
  const fromRender = process.argv.includes('--from-render');
  loadRootEnv();
  if (fromRender) {
    await loadPlatformSecretsFromRender();
  }

  const network = process.env.TON_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
  if (network !== 'testnet') {
    throw new Error('Standalone deploy script supports testnet only for now');
  }

  const mnemonic = process.env.PLATFORM_WALLET_MNEMONIC ?? process.env.WALLET_MNEMONIC;
  if (!mnemonic?.trim()) {
    throw new Error('PLATFORM_WALLET_MNEMONIC required (.env or --from-render)');
  }

  const keyPair = await mnemonicToPrivateKey(mnemonic.split(/\s+/));
  const wallet = platformWalletFromMnemonic(keyPair.publicKey);
  const derived = wallet.address;

  // MVP: treasury/oracle = deployer (W5). Ignore stale V4 addresses on Render.
  const treasury = derived;
  const oracle = derived;
  const envTreasury = process.env.PLATFORM_TREASURY_ADDRESS?.trim();
  if (envTreasury && !Address.parse(envTreasury).equals(derived)) {
    console.warn(
      `Ignoring PLATFORM_TREASURY_ADDRESS=${envTreasury} (V4/stale); using W5 deployer ${derived.toString({ testOnly: true })}`,
    );
  }
  const jettonMaster = Address.parse(
    process.env.VITE_USDT_JETTON_MASTER?.trim() ||
      process.env.USDT_JETTON_MASTER?.trim() ||
      TESTNET_USDT_JETTON_MASTER,
  );

  const client = createTonClient('testnet');
  const walletContract = client.open(wallet);

  const vault = await EscrowVault.fromInit(oracle, treasury, jettonMaster, DEFAULT_GRACE_SECONDS);

  const deployerAddr = wallet.address.toString({ testOnly: true });
  let balance: bigint;
  try {
    balance = await withTonRetry('getBalance', () => walletContract.getBalance());
  } catch {
    balance = await fetchTestnetBalanceNano(deployerAddr);
  }
  console.log('Deployer (W5)', deployerAddr, 'balance', balance.toString(), 'nano');
  if (balance < toNano('0.2')) {
    throw new Error(
      `Insufficient testnet TON on deployer wallet ${deployerAddr} (need >= 0.2). ` +
        'If funds are in @wallet DeFi, ensure PLATFORM_WALLET_MNEMONIC matches that wallet.',
    );
  }

  const seqno = await withTonRetry('getSeqno', () => walletContract.getSeqno());
  await withTonRetry('sendTransfer', () =>
    walletContract.sendTransfer({
      seqno,
      secretKey: keyPair.secretKey,
      sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
      messages: [
        internal({
          to: vault.address,
          value: toNano('0.1'),
          init: vault.init,
          bounce: false,
        }),
      ],
    }),
  );

  console.log('Deploy tx sent, waiting for confirmation…');
  let deployed = false;
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    const state = await client.getContractState(vault.address);
    if (state.state === 'active') {
      deployed = true;
      break;
    }
  }

  if (!deployed) {
    throw new Error('Vault deploy not confirmed within timeout');
  }

  const addressRaw = vault.address.toString({ testOnly: true });
  const outPath = writeDeployment(network, {
    ...existingDeployment(network),
    escrowVaultAddress: addressRaw,
    treasuryAddress: treasury.toString({ testOnly: true }),
    oracleAddress: oracle.toString({ testOnly: true }),
    deployerAddress: deployerAddr,
    jettonMaster: jettonMaster.toString({ testOnly: true }),
    network,
    deployedAt: new Date().toISOString(),
  });

  console.log('EscrowVault deployed');
  console.log('ESCROW_VAULT_ADDRESS=', addressRaw);
  console.log('PLATFORM_WALLET_ADDRESS (W5)=', deployerAddr);
  console.log('Saved', outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
