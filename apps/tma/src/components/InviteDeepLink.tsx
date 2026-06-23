import { useState } from 'react';
import { copyToClipboard } from '../lib/clipboard';

interface InviteDeepLinkProps {
  url: string;
  label?: string;
}

function truncateUrl(url: string, maxLength = 48): string {
  if (url.length <= maxLength) return url;
  return `${url.slice(0, maxLength - 1)}…`;
}

export function InviteDeepLink({ url, label }: InviteDeepLinkProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await copyToClipboard(url);
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred('light');
      window.Telegram?.WebApp?.showAlert?.('Link copied');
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
        <span className="copyable-link-value">{truncateUrl(url)}</span>
        <span className="copyable-link-action">{copied ? 'Copied' : 'Tap to copy'}</span>
      </button>
    </div>
  );
}
