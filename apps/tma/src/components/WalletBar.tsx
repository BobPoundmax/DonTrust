import { useEffect, useState } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Button } from '@telegram-apps/telegram-ui';
import { useAuth } from '../context/AuthContext';

function formatAddress(address: string): string {
  if (address.length <= 14) return address;
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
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
          <button type="button" className="wallet-address" onClick={() => void handleCopy()}>
            <span className="wallet-address-value">{formatAddress(address)}</span>
            <span className="wallet-address-action">{copied ? 'Copied' : 'Tap to copy'}</span>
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
