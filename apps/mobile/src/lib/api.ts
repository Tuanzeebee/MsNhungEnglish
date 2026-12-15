import { createApiClient, type Schemas } from '@msnhung/api-client';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type { Schemas };
export { errorMessage } from '@msnhung/api-client';

// Android emulator reaches the host machine at 10.0.2.2. On a real phone set
// EXPO_PUBLIC_API_URL to the computer's LAN address (e.g. http://192.168.1.10:8080).
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080');

const ACCESS = 'access_token';
const REFRESH = 'refresh_token';

export async function saveTokens(t: Schemas['Tokens']) {
  await SecureStore.setItemAsync(ACCESS, t.access_token);
  await SecureStore.setItemAsync(REFRESH, t.refresh_token);
}

export async function clearTokens() {
  await SecureStore.deleteItemAsync(ACCESS);
  await SecureStore.deleteItemAsync(REFRESH);
}

export function getRefreshToken() {
  return SecureStore.getItemAsync(REFRESH);
}

// Rotating refresh token: trade it for a new pair. Concurrent 401s share one refresh.
let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const refresh_token = await SecureStore.getItemAsync(REFRESH);
    if (!refresh_token) return false;
    const res = await fetch(`${API_URL}/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client': 'mobile' },
      body: JSON.stringify({ refresh_token }),
    }).catch(() => null);
    if (!res?.ok) {
      if (res?.status === 401) await clearTokens();
      return false;
    }
    const body = (await res.json()) as Schemas['AuthResponse'];
    if (body.tokens) await saveTokens(body.tokens);
    return true;
  })().finally(() => (refreshing = null));
  return refreshing;
}

// X-Client: mobile → the API returns tokens in the body (no cookies); we send them as Bearer.
async function authFetch(request: Request): Promise<Response> {
  const send = async (req: Request) => {
    const token = await SecureStore.getItemAsync(ACCESS);
    if (token) req.headers.set('Authorization', `Bearer ${token}`);
    req.headers.set('X-Client', 'mobile');
    return fetch(req);
  };
  const retry = request.clone();
  const res = await send(request);
  if (res.status !== 401 || new URL(request.url).pathname.startsWith('/v1/auth/')) return res;
  return (await refresh()) ? send(retry) : res;
}

export const api = createApiClient({ baseUrl: API_URL, fetch: authFetch });
