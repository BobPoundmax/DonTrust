import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AppRoot } from '@telegram-apps/telegram-ui';
import '@telegram-apps/telegram-ui/dist/styles.css';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import { THEME } from '@tonconnect/ui';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CreateDealPage } from './pages/CreateDealPage';
import { DashboardPage } from './pages/DashboardPage';
import { DealAcceptancePage } from './pages/deal/DealAcceptancePage';
import { DealChatPage } from './pages/deal/DealChatPage';
import { DealDeliverPage } from './pages/deal/DealDeliverPage';
import { DealDepositPage } from './pages/deal/DealDepositPage';
import { DealHubPage } from './pages/deal/DealHubPage';
import { DisputePage } from './pages/DisputePage';
import { HistoryPage } from './pages/HistoryPage';
import { InvitesPage } from './pages/InvitesPage';
import { Placeholder, Spinner } from '@telegram-apps/telegram-ui';
import {
  tonConnectActionsConfiguration,
  tonConnectWalletsListConfiguration,
} from './lib/tonConnectConfig';
import { TonConnectNetworkGuard } from './hooks/useTonConnectNetwork';

const manifestUrl = `${window.location.origin}/tonconnect-manifest.json`;

const tonConnectUiPreferences = {
  theme: THEME.DARK,
  colorsSet: {
    [THEME.DARK]: {
      accent: '#c9a86c',
      connectButton: {
        background: '#c9a86c',
        foreground: '#1a1510',
      },
      background: {
        primary: '#111113',
        secondary: '#1a1a1e',
        segment: '#222226',
        tint: '#2a2a2f',
        qr: '#ffffff',
      },
      text: {
        primary: '#ece8e1',
        secondary: '#8c8880',
      },
      icon: {
        primary: '#ece8e1',
        secondary: '#8c8880',
        tertiary: '#c9a86c',
        success: '#a8c686',
        error: '#e07a6a',
      },
    },
  },
};

function DeeplinkHandler() {
  const navigate = useNavigate();

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    tg?.ready();
    tg?.expand();

    const startParam = tg?.startParam ?? new URLSearchParams(window.location.search).get('tgWebAppStartParam');
    if (startParam === 'invites') {
      navigate('/invites', { replace: true });
    } else if (startParam?.startsWith('deal_')) {
      const dealId = startParam.replace('deal_', '');
      navigate(`/deals/${dealId}`, { replace: true });
    }
  }, [navigate]);

  return null;
}

function AppRoutes() {
  const { loading, error } = useAuth();

  if (loading) {
    return (
      <div className="app-shell">
        <Spinner size="l" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-shell">
        <Placeholder header="Auth error" description={error} />
      </div>
    );
  }

  return (
    <>
      <DeeplinkHandler />
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/deals/new" element={<CreateDealPage />} />
        <Route path="/invites" element={<InvitesPage />} />
        <Route path="/deals/:id" element={<DealHubPage />} />
        <Route path="/deals/:id/deposit" element={<DealDepositPage />} />
        <Route path="/deals/:id/chat" element={<DealChatPage />} />
        <Route path="/deals/:id/deliver" element={<DealDeliverPage />} />
        <Route path="/deals/:id/acceptance" element={<DealAcceptancePage />} />
        <Route path="/deals/:id/dispute" element={<DisputePage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export function App() {
  return (
    <TonConnectUIProvider
      manifestUrl={manifestUrl}
      uiPreferences={tonConnectUiPreferences}
      actionsConfiguration={tonConnectActionsConfiguration}
      walletsListConfiguration={tonConnectWalletsListConfiguration}
    >
      <AppRoot appearance="dark" platform="base" className="dontrust-app-root">
        <TonConnectNetworkGuard />
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </AppRoot>
    </TonConnectUIProvider>
  );
}
