import { useEffect, useState } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button, Spinner } from '@telegram-apps/telegram-ui';
import { useAuth } from '../context/AuthContext';
import { useWalletBalances } from '../hooks/useWalletBalances';
import { tonNetwork } from '../lib/tonConfig';
import {
  expectedNetworkLabel,
  isWalletOnExpectedNetwork,
  walletNetworkMismatchMessage,
} from '../lib/tonConnectConfig';
import { usePrepareTonConnect } from '../hooks/useTonConnectNetwork';
import { copyToClipboard } from '../lib/clipboard';

function formatAddress(address: string): string {
  if (address.length <= 14) return address;
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

function BalanceValue({ loading, error, value }: { loading: boolean; error: string | null; value: string }) {
  if (loading) return <Spinner size="s" />;
  if (error) return <span className="wallet-balance-unavailable">—</span>;
  return <span className="wallet-balance-value">{value}</span>;
}

export function WalletBar() {
  const wallet = useTonWallet();
  const [tonConnectUI] = useTonConnectUI();
  const { user, setWalletAddress } = useAuth();
  const [copied, setCopied] = useState(false);

  const prepareTonConnect = usePrepareTonConnect();
  const address = wallet?.account.address ?? user?.walletAddress ?? null;
  const walletChain = wallet?.account.chain;
  const networkMismatch = Boolean(walletChain && !isWalletOnExpectedNetwork(walletChain));
  const { ton, usdt, loading, error, refresh } = useWalletBalances(address);

  useEffect(() => {
    const walletAddress = wallet?.account.address ?? null;
    if (walletAddress !== user?.walletAddress) {
      void setWalletAddress(walletAddress).catch(console.error);
    }
  }, [wallet?.account.address, user?.walletAddress, setWalletAddress]);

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
    void tonConnectUI.disconnect();
  };

  return (
    <div className="wallet-bar">
      <div className="wallet-bar-top">
        <span className="wallet-bar-title">Wallet</span>
        <span className="wallet-bar-badge">{tonNetwork}</span>
      </div>

      {address ? (
        <>
          <div className="wallet-bar-row">
            <button type="button" className="copyable-link wallet-address" onClick={() => void handleCopy()}>
              <span className="copyable-link-value wallet-address-value">{formatAddress(address)}</span>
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
        <Button
          stretched
          mode="bezeled"
          className="wallet-connect-btn"
          onClick={() => {
            prepareTonConnect();
            tonConnectUI.openModal();
          }}
        >
          Connect wallet ({expectedNetworkLabel()})
        </Button>
      )}
    </div>
  );
}

export function useWalletConnected(): boolean {
  const wallet = useTonWallet();
  const { user } = useAuth();
  if (wallet?.account.chain && !isWalletOnExpectedNetwork(wallet.account.chain)) {
    return false;
  }
  return Boolean(user?.walletAddress);
}
