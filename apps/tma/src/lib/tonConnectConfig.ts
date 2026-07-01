import { CHAIN, type SendTransactionRequest } from '@tonconnect/sdk';
import type { ActionConfiguration } from '@tonconnect/ui';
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
