import { useState } from 'react';
import { Button, Spinner } from '@telegram-apps/telegram-ui';
import { useAuth } from '../context/AuthContext';
import { useWalletBalances } from '../hooks/useWalletBalances';
import { useResolvedWalletAddress, useWalletSessionSync } from '../hooks/useWalletSessionSync';
import { tonNetwork } from '../lib/tonConfig';
import {
  expectedNetworkLabel,
  isWalletOnExpectedNetwork,
  walletNetworkMismatchMessage,
} from '../lib/tonConnectConfig';
import { walletConnectHint } from '../hooks/useTonConnectNetwork';
import { formatWalletAddressShort } from '../lib/walletAddress';
import { copyToClipboard } from '../lib/clipboard';

function BalanceValue({ loading, error, value }: { loading: boolean; error: string | null; value: string }) {
  if (loading) return <Spinner size="s" />;
  if (error) return <span className="wallet-balance-unavailable">—</span>;
  return <span className="wallet-balance-value">{value}</span>;
}

export function WalletBar() {
  const { setWalletAddress } = useAuth();
  const [copied, setCopied] = useState(false);
  const { wallet, restoreDone, tonConnectUI } = useWalletSessionSync();
  const address = useResolvedWalletAddress();
  const walletChain = wallet?.account.chain;
  const networkMismatch = Boolean(walletChain && !isWalletOnExpectedNetwork(walletChain));
  const { ton, usdt, loading, error, refresh } = useWalletBalances(address);
  const sessionPending = !restoreDone && tonConnectUI.connected;

  const handleCopy = async () => {
    if (!address) return;
    try {
      await copyToClipboard(address);
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred('light');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDisconnect = () => {
    void tonConnectUI.disconnect().then(() => setWalletAddress(null));
  };

  return (
    <div className="wallet-bar">
      <div className="wallet-bar-top">
        <span className="wallet-bar-title">Wallet</span>
        <span className="wallet-bar-badge">{tonNetwork}</span>
      </div>

      {sessionPending ? (
        <div className="wallet-bar-row">
          <Spinner size="s" />
          <span className="hint-text">Restoring wallet session…</span>
        </div>
      ) : address ? (
        <>
          <div className="wallet-bar-row">
            <button type="button" className="copyable-link wallet-address" onClick={() => void handleCopy()}>
              <span className="copyable-link-value wallet-address-value">
                {formatWalletAddressShort(address)}
              </span>
              <span className="copyable-link-action wallet-address-action">{copied ? 'Copied' : 'Tap to copy'}</span>
            </button>
            <Button size="s" mode="outline" className="wallet-action-btn" onClick={handleDisconnect}>
              Disconnect
            </Button>
          </div>

          <div className="wallet-balances">
            <div className="wallet-balance-item">
              <BalanceValue loading={loading} error={error} value={ton} />
              <span className="wallet-balance-label">TON</span>
            </div>
            <div className="wallet-balance-item">
              <BalanceValue loading={loading} error={error} value={usdt} />
              <span className="wallet-balance-label">USDT</span>
            </div>
            <Button
              size="s"
              mode="outline"
              className="wallet-action-btn"
              disabled={loading}
              onClick={() => void refresh()}
            >
              Refresh
            </Button>
          </div>

          {networkMismatch && (
            <p className="error-text">{walletNetworkMismatchMessage()}</p>
          )}

          {error && <p className="wallet-balance-hint hint-text">Balance unavailable</p>}
        </>
      ) : (
        <>
          <p className="hint-text wallet-connect-hint">{walletConnectHint()}</p>
          <Button
            stretched
            mode="bezeled"
            className="wallet-connect-btn"
            onClick={() => tonConnectUI.openModal()}
          >
            Connect wallet ({expectedNetworkLabel()})
          </Button>
        </>
      )}
    </div>
  );
}

export function useWalletConnected(): boolean {
  return Boolean(useResolvedWalletAddress());
}
