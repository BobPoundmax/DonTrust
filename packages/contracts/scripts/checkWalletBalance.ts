import { mnemonicToPrivateKey } from '@ton/crypto';
import { TonClient, WalletContractV4, WalletContractV5R1 } from '@ton/ton';
import { loadRootEnv } from './loadEnv';
import { loadPlatformSecretsFromRender } from './loadRenderSecrets';

async function main(): Promise<void> {
  await loadPlatformSecretsFromRender();
  loadRootEnv();

  const mnemonic = process.env.PLATFORM_WALLET_MNEMONIC?.trim();
  if (!mnemonic) {
    throw new Error('No PLATFORM_WALLET_MNEMONIC on Render');
  }

  console.log('Mnemonic words:', mnemonic.split(/\s+/).length);

  const keyPair = await mnemonicToPrivateKey(mnemonic.split(/\s+/));
  const client = new TonClient({ endpoint: 'https://testnet.toncenter.com/api/v2/jsonRPC' });

  const candidates = [
    ['V4', WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey })],
    ['V5R1', WalletContractV5R1.create({ workchain: 0, publicKey: keyPair.publicKey })],
  ] as const;

  for (const [label, wallet] of candidates) {
    const addr = wallet.address.toString({ testOnly: true });
    let balance = 'error';
    try {
      balance = (await client.open(wallet).getBalance()).toString();
    } catch (e) {
      balance = e instanceof Error ? e.message : String(e);
    }
    console.log(`${label}: ${addr} balance=${balance} nano`);
  }

  const treasury = process.env.PLATFORM_TREASURY_ADDRESS?.trim();
  if (treasury) {
    const res = await fetch(`https://testnet.tonapi.io/v2/accounts/${treasury}`);
    console.log('Render PLATFORM_TREASURY_ADDRESS tonapi:', await res.text());
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
