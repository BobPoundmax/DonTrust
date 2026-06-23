import { useState } from 'react';
import { copyToClipboard } from '../lib/clipboard';

interface InviteDeepLinkProps {
  url: string;
  label?: string;
}

export function InviteDeepLink({ url, label }: InviteDeepLinkProps) {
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
    <div className="invite-link-block">
      {label && <p className="invite-link-label">{label}</p>}
      <button type="button" className="copyable-link" onClick={() => void handleCopy()}>
        <span className="copyable-link-value">{url}</span>
        <span className="copyable-link-action">{copied ? 'Copied' : 'Tap to copy'}</span>
      </button>
    </div>
  );
}
