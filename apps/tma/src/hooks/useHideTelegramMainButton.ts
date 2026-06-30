import { useEffect } from 'react';

/** Keep Telegram native MainButton hidden — money CTAs live in-app only. */
export function useHideTelegramMainButton() {
  useEffect(() => {
    const mainButton = window.Telegram?.WebApp?.MainButton;
    if (!mainButton) return;
    mainButton.hide();
    return () => {
      mainButton.hide();
    };
  }, []);
}
