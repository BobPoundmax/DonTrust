import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DisputeDetailPage } from './pages/DisputeDetailPage';
import { DisputesPage } from './pages/DisputesPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRoutes() {
  const { loading, error } = useAuth();

  if (loading) {
    return (
      <div className="shell">
        <p className="muted">Authenticating…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="shell">
        <h1>Access denied</h1>
        <p className="error-text">{error}</p>
        <p className="muted">Open via the admin Telegram bot. Your Telegram ID must be in ADMIN_TELEGRAM_IDS.</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<DisputesPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/disputes/:dealId" element={<DisputeDetailPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
