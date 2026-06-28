import { CHAIN, type SendTransactionRequest } from '@tonconnect/sdk';
import type { ActionConfiguration, WalletsListConfiguration } from '@tonconnect/ui';
import { Address } from '@ton/core';
import { tonNetwork } from './tonConfig';
import { tonConnectValidUntil } from './escrowMessages';

export function tonConnectChain(): CHAIN {
  return tonNetwork === 'mainnet' ? CHAIN.MAINNET : CHAIN.TESTNET;
}

export function expectedNetworkLabel(): string {
  return tonNetwork === 'mainnet' ? 'Mainnet' : 'Testnet';
}

export function isWalletOnExpectedNetwork(walletChain: string | undefined): boolean {
  if (!walletChain) return true;
  return walletChain === tonConnectChain();
}

export function walletNetworkMismatchMessage(): string {
  return `Wallet is on the wrong network. Open @wallet, switch to ${expectedNetworkLabel()}, then Disconnect and Connect again in Don Trust.`;
}

type TwaReturnUrl = ActionConfiguration['twaReturnUrl'];

/** Return URL for TMA → @wallet → back to this Mini App (required for Telegram Wallet). */
export function buildTwaReturnUrl(): TwaReturnUrl | undefined {
  const username = import.meta.env.VITE_TELEGRAM_BOT_USERNAME?.replace(/^@/, '').trim();
  if (!username) return undefined;

  const shortName = import.meta.env.VITE_TELEGRAM_TMA_APP_SHORT_NAME?.replace(/^\//, '').trim();
  const url = shortName ? `https://t.me/${username}/${shortName}` : `https://t.me/${username}`;
  return url as TwaReturnUrl;
}

export function normalizeTonConnectAddress(address: string): string {
  try {
    return Address.parse(address).toString({
      bounceable: true,
      testOnly: tonNetwork === 'testnet',
      urlSafe: true,
    });
  } catch {
    return address;
  }
}

export function buildSendTransactionRequest(
  messages: SendTransactionRequest['messages'],
): SendTransactionRequest {
  // #region agent log
  fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ab1b0b' },
    body: JSON.stringify({
      sessionId: 'ab1b0b',
      hypothesisId: 'G',
      location: 'tonConnectConfig.ts:buildSendTransactionRequest',
      message: 'tonconnect tx request',
      data: {
        network: tonConnectChain(),
        twaReturnUrl: buildTwaReturnUrl(),
        messageCount: messages.length,
        addresses: messages.map((m) => m.address),
        amounts: messages.map((m) => m.amount),
      },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

  return {
    validUntil: tonConnectValidUntil(),
    network: tonConnectChain(),
    messages: messages.map((message) => ({
      ...message,
      address: normalizeTonConnectAddress(message.address),
    })),
  };
}

export const tonConnectActionsConfiguration: ActionConfiguration = (() => {
  const twaReturnUrl = buildTwaReturnUrl();
  return twaReturnUrl
    ? { twaReturnUrl, returnStrategy: 'back' }
    : { returnStrategy: 'back' };
})();

export const tonConnectWalletsListConfiguration: WalletsListConfiguration = {
  includeWallets: [
    {
      appName: 'telegram-wallet',
      name: 'Wallet',
      imageUrl: 'https://wallet.tg/images/logo-288.png',
      aboutUrl: 'https://wallet.tg/',
      universalLink: 'https://t.me/wallet?attach=wallet',
      bridgeUrl: 'https://bridge.tonapi.io/bridge',
      platforms: ['ios', 'android', 'macos', 'windows', 'linux'],
    },
  ],
};
