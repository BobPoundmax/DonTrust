import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Address, toNano } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import { EscrowVault } from '../build/EscrowVault/EscrowVault_EscrowVault';
import { loadRootEnv, syncBlueprintWalletEnv, writeDeployment } from './loadEnv';

const DEFAULT_GRACE_SECONDS = 7n * 86400n;
const TESTNET_USDT_JETTON_MASTER = 'kQD0GKBM8ZbryVk2aESmzfU6b9b_8era_IkvBSELujFZPsyy';

/** Keep the previously deployed factory address in testnet.json when writing the vault address. */
function existingDeployment(network: string): Record<string, string> {
  const path = resolve(__dirname, `../deployments/${network}.json`);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

export async function run(provider: NetworkProvider) {
  loadRootEnv();
  syncBlueprintWalletEnv();

  const network = process.env.TON_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
  const testnet = network === 'testnet';

  const sender = provider.sender().address;
  if (!sender) {
    throw new Error('No sender address available from blueprint wallet');
  }

  const treasury = process.env.PLATFORM_TREASURY_ADDRESS?.trim()
    ? Address.parse(process.env.PLATFORM_TREASURY_ADDRESS)
    : sender;
  const oracle = process.env.PLATFORM_ORACLE_ADDRESS?.trim()
    ? Address.parse(process.env.PLATFORM_ORACLE_ADDRESS)
    : sender;
  const jettonMaster = Address.parse(
    process.env.VITE_USDT_JETTON_MASTER?.trim() ||
      process.env.USDT_JETTON_MASTER?.trim() ||
      TESTNET_USDT_JETTON_MASTER,
  );

  const vault = provider.open(
    await EscrowVault.fromInit(oracle, treasury, jettonMaster, DEFAULT_GRACE_SECONDS),
  );

  await vault.send(provider.sender(), { value: toNano('0.1') }, null);
  await provider.waitForDeploy(vault.address);

  const addressRaw = vault.address.toString({ testOnly: testnet });
  const outPath = writeDeployment(network, {
    ...existingDeployment(network),
    escrowVaultAddress: addressRaw,
    treasuryAddress: treasury.toString({ testOnly: testnet }),
    oracleAddress: oracle.toString({ testOnly: testnet }),
    jettonMaster: jettonMaster.toString({ testOnly: testnet }),
    network,
    deployedAt: new Date().toISOString(),
  });

  console.log('EscrowVault deployed');
  console.log('ESCROW_VAULT_ADDRESS=', addressRaw);
  console.log('PLATFORM_TREASURY_ADDRESS=', treasury.toString({ testOnly: testnet }));
  console.log('PLATFORM_ORACLE_ADDRESS=', oracle.toString({ testOnly: testnet }));
  console.log('Saved', outPath);
}
