interface DealIdLineProps {
  dealId: string;
  className?: string;
}

function copyDealId(dealId: string) {
  void navigator.clipboard.writeText(dealId).then(
    () => {
      const tg = window.Telegram?.WebApp;
      if (tg?.showPopup) {
        tg.showPopup({
          title: 'Copied',
          message: dealId,
          buttons: [{ type: 'ok', text: 'OK' }],
        });
      } else if (tg?.showAlert) {
        tg.showAlert(dealId);
      }
      tg?.HapticFeedback?.impactOccurred('light');
    },
    () => {
      window.Telegram?.WebApp?.showAlert?.(dealId);
    },
  );
}

export function DealIdLine({ dealId, className }: DealIdLineProps) {
  return (
    <p className={['deal-id-line', className].filter(Boolean).join(' ')}>
      <span className="hint-text">Deal ID: </span>
      <button type="button" className="deal-id-value" onClick={() => copyDealId(dealId)}>
        <code>{dealId}</code>
      </button>
    </p>
  );
}

export function dealIdListPrefix(dealId: string): string {
  return `ID ${dealId}`;
}
