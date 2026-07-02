import { Spinner } from '@telegram-apps/telegram-ui';

type LoadingOverlayProps = {
  visible: boolean;
};

export function LoadingOverlay({ visible }: LoadingOverlayProps) {
  if (!visible) return null;

  return (
    <div className="loading-overlay" role="status" aria-busy="true" aria-live="polite">
      <Spinner size="m" />
    </div>
  );
}
