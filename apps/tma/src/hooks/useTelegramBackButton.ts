import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export function useTelegramBackButton(to: string) {
  const navigate = useNavigate();

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const backButton = tg?.BackButton;
    if (!backButton) return;

    const onBack = () => navigate(to);
    backButton.show();
    backButton.onClick(onBack);

    return () => {
      backButton.offClick(onBack);
      backButton.hide();
    };
  }, [navigate, to]);
}
