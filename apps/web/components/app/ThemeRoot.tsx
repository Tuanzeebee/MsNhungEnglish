import { Suspense, type ReactNode } from 'react';
import { LOOK_SCRIPT } from '@/lib/look';
import { SessionProvider } from './Session';

/** Everything students use sits in here: it carries the theme, the background and the signed-in session. */
export function ThemeRoot({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      id="app"
      data-theme="atlas"
      data-bg="atlas"
      suppressHydrationWarning // LOOK_SCRIPT changes both attributes before React starts
      className={`app ${className}`}
    >
      <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      <div className="app-bg" aria-hidden="true" />
      <Suspense>
        <SessionProvider>{children}</SessionProvider>
      </Suspense>
    </div>
  );
}
