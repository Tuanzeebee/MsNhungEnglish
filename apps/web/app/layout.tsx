import type { Metadata, Viewport } from 'next';
import { Baloo_2, Manrope, Nunito } from 'next/font/google';
import tokens from '@msnhung/tokens';
import { SITE } from '@/lib/site';
import './globals.css';

// Vietnamese subset is required: with latin only, diacritics fall back to Arial.
const nunito = Nunito({
  variable: '--font-nunito',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800', '900'],
});

// Headings of Atlas (the default look).
const baloo = Baloo_2({
  variable: '--font-baloo',
  subsets: ['latin', 'vietnamese'],
});
// Tide (admin, and students who pick it): not preloaded for everyone else.
const manrope = Manrope({
  variable: '--font-manrope',
  subsets: ['latin', 'vietnamese'],
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.brand} - Học tiếng Anh & luyện thi trực tuyến`,
    template: `%s - ${SITE.brand}`,
  },
  description: SITE.description,
  openGraph: { siteName: SITE.brand, locale: 'vi_VN', type: 'website' },
  appleWebApp: { title: 'Ms.Nhung' }, // name under the iPhone icon
};

export const viewport: Viewport = { themeColor: tokens.themes.atlas.page };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      data-scroll-behavior="smooth"
      lang="vi"
      className={`${nunito.variable} ${baloo.variable} ${manrope.variable} antialiased`}
    >
      <body className="min-h-screen bg-page font-sans">{children}</body>
    </html>
  );
}
