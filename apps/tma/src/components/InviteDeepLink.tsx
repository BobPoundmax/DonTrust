import { useState } from 'react';
import { copyToClipboard } from '../lib/clipboard';

interface InviteDeepLinkProps {
  url: string;
}

export function InviteDeepLink({ url }: InviteDeepLinkProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await copyToClipboard(url);
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred('light');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <button type="button" className="copyable-link" onClick={() => void handleCopy()}>
      <span className="copyable-link-value">{url}</span>
      <span className="copyable-link-action">{copied ? 'Copied' : 'Tap to copy'}</span>
    </button>
  );
}
