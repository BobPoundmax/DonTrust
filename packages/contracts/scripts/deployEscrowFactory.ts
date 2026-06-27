import { Address, toNano } from '@ton/core';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { WalletContractV5R1 } from '@ton/ton';
import { EscrowFactory } from '../build/EscrowFactory/EscrowFactory_EscrowFactory';
import { NetworkProvider } from '@ton/blueprint';
import { loadRootEnv, syncBlueprintWalletEnv, writeDeployment } from './loadEnv';

const DEFAULT_GRACE_SECONDS = 7n * 86400n;
const TESTNET_USDT_JETTON_MASTER = 'kQD0GKBM8ZbryVk2aESmzfU6b9b_8era_IkvBSELujFZPsyy';

async function walletAddressFromMnemonic(mnemonic: string, testnet: boolean): Promise<Address> {
  const keyPair = await mnemonicToPrivateKey(mnemonic.split(/\s+/));
  const wallet = WalletContractV5R1.create({ publicKey: keyPair.publicKey });
  return wallet.address;
}

export async function run(provider: NetworkProvider) {
  loadRootEnv();
  syncBlueprintWalletEnv();

  const network = process.env.TON_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
  const testnet = network === 'testnet';
  const mnemonic = process.env.PLATFORM_WALLET_MNEMONIC ?? process.env.WALLET_MNEMONIC;
  if (!mnemonic?.trim()) {
    throw new Error('PLATFORM_WALLET_MNEMONIC or WALLET_MNEMONIC required in .env');
  }

  const derived = await walletAddressFromMnemonic(mnemonic, testnet);
  const treasury = process.env.PLATFORM_TREASURY_ADDRESS?.trim()
    ? Address.parse(process.env.PLATFORM_TREASURY_ADDRESS)
    : derived;
  const oracle = process.env.PLATFORM_ORACLE_ADDRESS?.trim()
    ? Address.parse(process.env.PLATFORM_ORACLE_ADDRESS)
    : derived;
  const jettonMaster = Address.parse(
    process.env.VITE_USDT_JETTON_MASTER?.trim() || TESTNET_USDT_JETTON_MASTER,
  );

  const escrowFactory = provider.open(
    await EscrowFactory.fromInit(treasury, oracle, jettonMaster, DEFAULT_GRACE_SECONDS),
  );

  await escrowFactory.send(
    provider.sender(),
    { value: toNano('0.1') },
    null,
  );

  await provider.waitForDeploy(escrowFactory.address);

  const addressRaw = escrowFactory.address.toString({ testOnly: testnet });
  const outPath = writeDeployment(network, {
    escrowFactoryAddress: addressRaw,
    treasuryAddress: treasury.toString({ testOnly: testnet }),
    oracleAddress: oracle.toString({ testOnly: testnet }),
    jettonMaster: jettonMaster.toString({ testOnly: testnet }),
    network,
    deployedAt: new Date().toISOString(),
  });

  console.log('EscrowFactory deployed');
  console.log('ESCROW_FACTORY_ADDRESS=', addressRaw);
  console.log('PLATFORM_TREASURY_ADDRESS=', treasury.toString({ testOnly: testnet }));
  console.log('PLATFORM_ORACLE_ADDRESS=', oracle.toString({ testOnly: testnet }));
  console.log('Saved', outPath);
}
