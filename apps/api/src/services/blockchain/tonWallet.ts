import { mnemonicToPrivateKey } from '@ton/crypto';
import { internal, SendMode, toNano } from '@ton/core';
import { TonClient, WalletContractV5R1, type OpenedContract } from '@ton/ton';
import { config } from '../../config.js';
import { withTonRetry } from './tonRetry.js';

let cachedClient: TonClient | null = null;
let cachedWallet: OpenedContract<WalletContractV5R1> | null = null;
let cachedKeyPair: Awaited<ReturnType<typeof mnemonicToPrivateKey>> | null = null;

export function createTonClient(): TonClient {
  if (cachedClient) return cachedClient;
  const testnet = config.tonNetwork === 'testnet';
  cachedClient = new TonClient({
    endpoint: testnet
      ? 'https://testnet.toncenter.com/api/v2/jsonRPC'
      : 'https://toncenter.com/api/v2/jsonRPC',
    apiKey: config.toncenterApiKey || undefined,
  });
  return cachedClient;
}

export async function getOracleWallet(): Promise<OpenedContract<WalletContractV5R1>> {
  if (cachedWallet && cachedKeyPair) return cachedWallet;
  const words = config.platformWalletMnemonic.trim().split(/\s+/);
  if (words.length < 12) {
    throw new Error('PLATFORM_WALLET_MNEMONIC is not configured');
  }
  cachedKeyPair = await mnemonicToPrivateKey(words);
  const wallet = WalletContractV5R1.create({ publicKey: cachedKeyPair.publicKey });
  cachedWallet = createTonClient().open(wallet);
  return cachedWallet;
}

export async function getPlatformWalletAddress(): Promise<string> {
  const wallet = await getOracleWallet();
  return wallet.address.toString({
    testOnly: config.tonNetwork === 'testnet',
    bounceable: true,
  });
}

export async function sendOracleMessage(params: {
  to: import('@ton/core').Address;
  body: import('@ton/core').Cell;
  valueTon?: string;
}): Promise<string> {
  const wallet = await getOracleWallet();
  const seqno = await withTonRetry('getSeqno', () => wallet.getSeqno());
  await withTonRetry('sendTransfer', () =>
    wallet.sendTransfer({
      seqno,
      secretKey: cachedKeyPair!.secretKey,
      sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
      messages: [
        internal({
          to: params.to,
          value: toNano(params.valueTon ?? '0.05'),
          bounce: true,
          body: params.body,
        }),
      ],
    }),
  );
  return `${wallet.address.toString()}:${seqno}`;
}
