import 'server-only';
import { connection } from 'next/server';
import { cache } from 'react';
import { serverApi, type Schemas } from './api';

// Public data for server components. Rendered per request (inside <Suspense>), so new exams
// show up immediately. If the API is down the page still renders, with empty lists.
export const getExams = cache(async () => {
  await connection();
  const { data } = await serverApi.GET('/v1/exams').catch(() => ({ data: undefined }));
  return data ?? [];
});

export const getVocabSets = cache(async () => {
  await connection();
  const { data } = await serverApi.GET('/v1/vocab-sets').catch(() => ({ data: undefined }));
  return data ?? [];
});

export const getShop = cache(async () => {
  await connection();
  const { data } = await serverApi.GET('/v1/shop').catch(() => ({ data: undefined }));
  return data ?? { enabled: false, exams: [] };
});

export const getShowcase = cache(async (kind: Schemas['ShowcaseKind']) => {
  await connection();
  const { data } = await serverApi
    .GET('/v1/showcase', { params: { query: { kind } } })
    .catch(() => ({ data: undefined }));
  return data ?? [];
});
