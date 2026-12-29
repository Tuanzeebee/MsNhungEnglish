import { Suspense, type ReactNode } from 'react';
import { LookScript } from './LookScript';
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
      suppressHydrationWarning // LOOK_SCRIPT changes the attributes before React starts
      className={`app ${className}`}
    >
      <LookScript />
      <div className="app-bg" aria-hidden="true" />
      <Suspense>
        <SessionProvider>{children}</SessionProvider>
      </Suspense>
    </div>
  );
}
