import path from 'node:path';
import type { NextConfig } from 'next';

const monorepoRoot = path.join(__dirname, '../..');

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Agent guidance lives in apps/web/CLAUDE.md; don't let `next dev` write AGENTS.md.
  agentRules: false,
  // Docker Desktop (Windows/macOS) bind mounts don't deliver file events; the dev container sets
  // NEXT_WATCH_POLL_MS. Unset on the host, where native file watching works.
  watchOptions: process.env.NEXT_WATCH_POLL_MS
    ? { pollIntervalMs: Number(process.env.NEXT_WATCH_POLL_MS) }
    : undefined,
  experimental: { agentUpgrade: false },
  // Standalone output for infra/docker/web.Dockerfile; trace from the monorepo root so
  // workspace packages (@msnhung/*) are included.
  output: 'standalone',
  outputFileTracingRoot: monorepoRoot,
  transpilePackages: ['@msnhung/api-client', '@msnhung/tokens'],
  turbopack: {
    root: monorepoRoot,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  images: {
    // Placeholder photos come from Unsplash (lib/images.ts), resized by their CDN.
    loader: 'custom',
    loaderFile: './lib/image-loader.ts',
  },
};

export default nextConfig;
