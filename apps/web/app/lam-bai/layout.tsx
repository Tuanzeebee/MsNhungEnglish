import type { ReactNode } from 'react';
import { ThemeRoot } from '@/components/app/ThemeRoot';
import '../shell.css';

// The student's colors on a quiet background, without the menu: nothing to look at but the questions.
export default function Layout({ children }: { children: ReactNode }) {
  return <ThemeRoot className="app-calm">{children}</ThemeRoot>;
}
