import type { Metadata, Viewport } from 'next';
import { Nunito } from 'next/font/google';
import tokens from '@msnhung/tokens';
import { SITE } from '@/lib/site';
import './globals.css';

// Vietnamese subset is required: with latin only, diacritics fall back to Arial.
const nunito = Nunito({
  variable: '--font-nunito',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800', '900'],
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

export const viewport: Viewport = { themeColor: tokens.colors.brand.DEFAULT };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html data-scroll-behavior="smooth" lang="vi" className={`${nunito.variable} antialiased`}>
      <body className="min-h-screen bg-white font-sans">{children}</body>
    </html>
  );
}
