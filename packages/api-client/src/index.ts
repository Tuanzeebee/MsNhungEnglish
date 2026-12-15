// Typed client for the Ms.Nhung English API, shared by apps/web and apps/mobile.
// schema.d.ts is generated from docs/openapi.yaml: run `make api-client` after changing the spec.
import createClient, { type Client, type ClientOptions, type Middleware } from 'openapi-fetch';
import type { components, paths } from './schema';

export type { components, paths };
export type Schemas = components['schemas'];
export type ApiClient = Client<paths>;
export type ApiError = Schemas['Error']['error'];
export type { Middleware };

export function createApiClient(options: ClientOptions): ApiClient {
  return createClient<paths>(options);
}

/** Reads the Vietnamese, user-facing message from an API error body. */
export function errorMessage(
  error: unknown,
  fallback = 'Có lỗi xảy ra, vui lòng thử lại.',
): string {
  const e = (error as { error?: ApiError } | undefined)?.error;
  return e?.message ?? fallback;
}
