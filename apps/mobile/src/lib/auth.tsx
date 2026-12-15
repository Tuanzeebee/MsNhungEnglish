import { createContext, use, useCallback, useEffect, useState } from 'react';
import { api, clearTokens, errorMessage, getRefreshToken, saveTokens, type Schemas } from './api';

type User = Schemas['User'];
type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<string | null>;
  register: (name: string, email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .GET('/v1/me')
      .then(({ data }) => setUser(data ?? null))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // Returns an error message, or null on success.
  const finish = useCallback(async (res: { data?: Schemas['AuthResponse']; error?: unknown }) => {
    if (!res.data?.tokens) return errorMessage(res.error);
    await saveTokens(res.data.tokens);
    setUser(res.data.user);
    return null;
  }, []);

  const value: AuthState = {
    user,
    loading,
    login: (email, password) =>
      api.POST('/v1/auth/login', { body: { email, password } }).then(finish),
    register: (name, email, password) =>
      api.POST('/v1/auth/register', { body: { name, email, password } }).then(finish),
    logout: async () => {
      // Revokes the refresh token on the server.
      const refresh_token = (await getRefreshToken()) ?? undefined;
      await api.POST('/v1/auth/logout', { body: { refresh_token } }).catch(() => {});
      await clearTokens();
      setUser(null);
    },
  };
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
