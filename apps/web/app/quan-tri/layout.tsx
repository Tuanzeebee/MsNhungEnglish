import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminShell } from './AdminShell';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Layout({ children }: LayoutProps<'/quan-tri'>) {
  // AdminShell reads usePathname(), which is runtime data on the dynamic admin routes.
  return (
    <Suspense>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
