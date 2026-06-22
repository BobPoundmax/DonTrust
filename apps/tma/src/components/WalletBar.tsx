import { useEffect, useState } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button } from '@telegram-apps/telegram-ui';
import { useAuth } from '../context/AuthContext';
import { copyToClipboard } from '../lib/clipboard';

function formatAddress(address: string): string {
  if (address.length <= 14) return address;
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

export function WalletBar() {
  const wallet = useTonWallet();
  const [tonConnectUI] = useTonConnectUI();
  const { user, setWalletAddress } = useAuth();
  const [copied, setCopied] = useState(false);

  const address = wallet?.account.address ?? user?.walletAddress ?? null;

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
        <span className="wallet-bar-badge">testnet</span>
      </div>

      {address ? (
        <div className="wallet-bar-row">
          <button type="button" className="copyable-link wallet-address" onClick={() => void handleCopy()}>
            <span className="copyable-link-value wallet-address-value">{formatAddress(address)}</span>
            <span className="copyable-link-action wallet-address-action">{copied ? 'Copied' : 'Tap to copy'}</span>
          </button>
          <Button size="s" mode="outline" className="wallet-disconnect" onClick={handleDisconnect}>
            Disconnect
          </Button>
        </div>
      ) : (
        <Button stretched mode="bezeled" className="wallet-connect-btn" onClick={() => tonConnectUI.openModal()}>
          Connect wallet
        </Button>
      )}
    </div>
  );
}

export function useWalletConnected(): boolean {
  const { user } = useAuth();
  return Boolean(user?.walletAddress);
}
