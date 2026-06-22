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
}

const AuthContext = createContext<AuthContextValue | null>(null);
const TOKEN_KEY = 'dontrust_admin_token';

function getInitData(): string {
  const tg = window.Telegram?.WebApp;
  if (tg?.initData) return tg.initData;

  const params = new URLSearchParams(window.location.search);
  if (params.get('devAdmin') === '1') {
    const user = { id: 1, username: 'dev_admin', first_name: 'Admin' };
    const initParams = new URLSearchParams();
    initParams.set('user', JSON.stringify(user));
    initParams.set('auth_date', String(Math.floor(Date.now() / 1000)));
    return initParams.toString();
  }

  const initParams = new URLSearchParams();
  initParams.set('user', JSON.stringify({ id: 1, username: 'dev_admin', first_name: 'Admin' }));
  initParams.set('auth_date', String(Math.floor(Date.now() / 1000)));
  return initParams.toString();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    tg?.ready();
    tg?.expand();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        setLoading(true);
        setError(null);

        if (!token) {
          const auth = await api.authTelegramAdmin(getInitData());
          if (cancelled) return;
          localStorage.setItem(TOKEN_KEY, auth.token);
          setToken(auth.token);
          setUser(auth.user);
        } else {
          await api.getSettings(token);
          if (cancelled) return;
          setUser({ id: 'admin', telegramId: '0', username: null, firstName: 'Admin', walletAddress: null });
        }
      } catch (e) {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setError(e instanceof Error ? e.message : 'Auth failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const value = useMemo(
    () => ({ token, user, loading, error }),
    [token, user, loading, error],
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
      };
    };
  }
}
