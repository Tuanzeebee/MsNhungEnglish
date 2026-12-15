import { createApiClient, type Schemas } from '@msnhung/api-client';

export type { Schemas };
export type ExamSummary = Schemas['ExamSummary'];
export type PublicExam = Schemas['PublicExam'];
export type FullExam = Schemas['FullExam'];
export type AttemptResult = Schemas['AttemptResult'];
export type VocabSet = Schemas['VocabSet'];
export type User = Schemas['User'];

// On a 401 the browser client refreshes the session once (rotating refresh token cookie) and retries.
async function fetchWithRefresh(request: Request): Promise<Response> {
  const retry = request.clone();
  const res = await fetch(request);
  if (res.status !== 401 || new URL(request.url).pathname.startsWith('/api/v1/auth/')) return res;
  const refreshed = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
  return refreshed.ok ? fetch(retry) : res;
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
