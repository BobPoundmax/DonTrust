import { useEffect } from 'react';
import { TonConnectButton, useTonWallet } from '@tonconnect/ui-react';
import { useAuth } from '../context/AuthContext';

export function WalletBar() {
  const wallet = useTonWallet();
  const { user, setWalletAddress } = useAuth();

  useEffect(() => {
    const address = wallet?.account.address ?? null;
    if (address !== user?.walletAddress) {
      void setWalletAddress(address).catch(console.error);
    }
  }, [wallet?.account.address, user?.walletAddress, setWalletAddress]);

  return (
    <div className="wallet-bar">
      <div style={{ marginBottom: 8, fontWeight: 600 }}>TON Wallet (testnet)</div>
      <TonConnectButton />
      {user?.walletAddress && (
        <p style={{ marginTop: 8, marginBottom: 0 }}>
          Connected: <code>{user.walletAddress}</code>
        </p>
      )}
    </div>
  );
}

export function useWalletConnected(): boolean {
  const { user } = useAuth();
  return Boolean(user?.walletAddress);
}
