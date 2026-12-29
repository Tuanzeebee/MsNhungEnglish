import type { MetadataRoute } from 'next';
import { POLICY_LINKS, SITE } from '@/lib/site';

// Static public pages. Exam pages need sign-in to start, so they are not listed.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    '/',
    '/phong-thi',
    '/de-chon-loc',
    '/tu-vung',
    '/thanh-tich',
    '/cai-app',
    ...POLICY_LINKS.map((l) => l.href),
  ].map((path) => ({
    url: new URL(path, SITE.url).toString(),
    changeFrequency: path === '/' || path === '/phong-thi' ? 'daily' : 'monthly',
  }));
}
