import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { UserDto } from '@dontrust/shared';
import { api } from '../api/client';

interface AuthContextValue {
  token: string | null;
  user: UserDto | null;
  loading: boolean;
  error: string | null;
  refreshUser: () => Promise<void>;
  setWalletAddress: (address: string | null) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getInitData(): string {
  const tg = window.Telegram?.WebApp;
  if (tg?.initData) return tg.initData;

  const role = new URLSearchParams(window.location.search).get('devRole');
  const user =
    role === 'executor'
      ? { id: 1002, username: 'dev_executor', first_name: 'Executor' }
      : { id: 1001, username: 'dev_customer', first_name: 'Customer' };

  const params = new URLSearchParams();
  params.set('user', JSON.stringify(user));
  params.set('auth_date', String(Math.floor(Date.now() / 1000)));
  return params.toString();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(
    () => localStorage.getItem('dontrust_token'),
  );
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const me = await api.getMe(token);
    setUser(me);
  }, [token]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const initData = getInitData();
      // #region agent log
      fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
        body: JSON.stringify({
          sessionId: 'dd9cb4',
          location: 'AuthContext.tsx:bootstrap',
          message: 'Auth bootstrap start',
          data: {
            hasStoredToken: Boolean(token),
            hasTgInitData: Boolean(window.Telegram?.WebApp?.initData),
            initDataLength: initData.length,
            apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:3001',
          },
          hypothesisId: 'B',
          timestamp: Date.now(),
          runId: 'pre-fix',
        }),
      }).catch(() => {});
      // #endregion
      try {
        setLoading(true);
        setError(null);

        if (!token) {
          const auth = await api.authTelegram(initData);
          if (cancelled) return;
          localStorage.setItem('dontrust_token', auth.token);
          setToken(auth.token);
          setUser(auth.user);
          // #region agent log
          fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
            body: JSON.stringify({
              sessionId: 'dd9cb4',
              location: 'AuthContext.tsx:authOk',
              message: 'Auth telegram success',
              data: { userId: auth.user.id },
              hypothesisId: 'B',
              timestamp: Date.now(),
              runId: 'pre-fix',
            }),
          }).catch(() => {});
          // #endregion
        } else {
          const me = await api.getMe(token);
          if (cancelled) return;
          setUser(me);
          // #region agent log
          fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
            body: JSON.stringify({
              sessionId: 'dd9cb4',
              location: 'AuthContext.tsx:getMeOk',
              message: 'GetMe success',
              data: { userId: me.id },
              hypothesisId: 'B',
              timestamp: Date.now(),
              runId: 'pre-fix',
            }),
          }).catch(() => {});
          // #endregion
        }
      } catch (e) {
        if (!cancelled) {
          localStorage.removeItem('dontrust_token');
          setToken(null);
          setError(e instanceof Error ? e.message : 'Auth failed');
          // #region agent log
          fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
            body: JSON.stringify({
              sessionId: 'dd9cb4',
              location: 'AuthContext.tsx:authErr',
              message: 'Auth bootstrap failed',
              data: { error: e instanceof Error ? e.message : String(e) },
              hypothesisId: 'B',
              timestamp: Date.now(),
              runId: 'pre-fix',
            }),
          }).catch(() => {});
          // #endregion
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          // #region agent log
          fetch('http://127.0.0.1:7477/ingest/b14186dd-dd2e-4148-9e81-ec9b084b1fed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'dd9cb4' },
            body: JSON.stringify({
              sessionId: 'dd9cb4',
              location: 'AuthContext.tsx:done',
              message: 'Auth bootstrap finished',
              data: {},
              hypothesisId: 'B',
              timestamp: Date.now(),
              runId: 'pre-fix',
            }),
          }).catch(() => {});
          // #endregion
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const setWalletAddress = useCallback(
    async (address: string | null) => {
      if (!token) return;
      const me = await api.patchMe(token, address);
      setUser(me);
    },
    [token],
  );

  const value = useMemo(
    () => ({ token, user, loading, error, refreshUser, setWalletAddress }),
    [token, user, loading, error, refreshUser, setWalletAddress],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready: () => void;
        expand: () => void;
        startParam?: string;
        BackButton?: {
          show: () => void;
          hide: () => void;
          onClick: (cb: () => void) => void;
          offClick: (cb: () => void) => void;
        };
        MainButton?: {
          setText: (text: string) => void;
          show: () => void;
          hide: () => void;
          showProgress: () => void;
          hideProgress: () => void;
          onClick: (cb: () => void) => void;
          offClick: (cb: () => void) => void;
        };
        showPopup?: (
          params: {
            title?: string;
            message: string;
            buttons?: { id?: string; type?: string; text: string }[];
          },
          callback?: (buttonId?: string) => void,
        ) => void;
        showAlert?: (message: string, callback?: () => void) => void;
        HapticFeedback?: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
        };
      };
    };
  }
}
