import type { ReactNode } from 'react';
import { AppFooter } from '@/components/app/AppFooter';
import { AppShell } from '@/components/app/AppShell';
import { ThemeRoot } from '@/components/app/ThemeRoot';
import '../shell.css';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <ThemeRoot>
      <AppShell footer={<AppFooter />}>{children}</AppShell>
    </ThemeRoot>
  );
}
