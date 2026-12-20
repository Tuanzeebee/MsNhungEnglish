import { createApiClient, errorMessage, type Schemas } from '@msnhung/api-client';

export type { Schemas };
export type ExamSummary = Schemas['ExamSummary'];
export type PublicExam = Schemas['PublicExam'];
export type FullExam = Schemas['FullExam'];
export type AttemptResult = Schemas['AttemptResult'];
export type VocabSet = Schemas['VocabSet'];
export type User = Schemas['User'];

/** The field messages of a 422 (e.g. "Mốc phải nằm trong kho từ của lớp."), else the error's message. */
export function errorText(error: unknown): string {
  const details = (error as { error?: { details?: Record<string, string> } } | undefined)?.error
    ?.details;
  return details && Object.keys(details).length > 0
    ? Object.values(details).join(' ')
    : errorMessage(error);
}

// One refresh at a time: the refresh token rotates, so parallel refreshes would race each other.
let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// On a 401 the browser client refreshes the session once (rotating refresh token cookie) and retries.
async function fetchWithRefresh(request: Request): Promise<Response> {
  const retry = request.clone();
  const res = await fetch(request);
  if (res.status !== 401 || new URL(request.url).pathname.startsWith('/api/v1/auth/')) return res;
  return (await refreshSession()) ? fetch(retry) : res;
}

/** For client components: same-origin /api/* (forwarded to the Go API by proxy.ts). */
export const browserApi = createApiClient({
  baseUrl: '/api',
  credentials: 'include',
  fetch: fetchWithRefresh,
});

/** For server components: talks to the API directly. Public data only (no cookies forwarded). */
export const serverApi = createApiClient({
  baseUrl: process.env.API_INTERNAL_URL ?? 'http://localhost:8080',
  cache: 'no-store',
});
