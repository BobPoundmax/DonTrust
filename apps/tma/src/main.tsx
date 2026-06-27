import './polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

// #region agent log
const __dbg = (location: string, message: string, data: Record<string, unknown>, hypothesisId: string) => {
  fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
    body: JSON.stringify({ sessionId: 'dd9cb4', location, message, data, hypothesisId, timestamp: Date.now(), runId: 'pre-fix' }),
  }).catch(() => {});
};
__dbg('main.tsx:boot', 'React mount starting', {
  hasRoot: Boolean(document.getElementById('root')),
  href: window.location.href,
  hasTelegramWebApp: Boolean(window.Telegram?.WebApp),
}, 'A');
window.addEventListener('error', (e) => {
  __dbg('main.tsx:error', 'Uncaught window error', { message: e.message, filename: e.filename, lineno: e.lineno }, 'A');
});
window.addEventListener('unhandledrejection', (e) => {
  __dbg('main.tsx:rejection', 'Unhandled promise rejection', { reason: String(e.reason) }, 'A');
});
// #endregion

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
