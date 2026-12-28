import type { MetadataRoute } from 'next';
import tokens from '@msnhung/tokens';
import { SITE } from '@/lib/site';

// Makes the site installable on phones (guide for students: /cai-app). There is no service worker on purpose:
// installing does not need one, and exams need the network anyway.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: SITE.brand,
    short_name: 'Ms.Nhung',
    description: SITE.description,
    lang: 'vi',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: tokens.themes.atlas.page,
    background_color: tokens.themes.atlas.page,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
