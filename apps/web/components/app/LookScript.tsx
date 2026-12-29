'use client';

import { LOOK_SCRIPT } from '@/lib/look';

/** Runs only while the server's HTML is parsed. After a soft navigation Session.tsx puts the look on instead. */
export function LookScript() {
  return (
    <script
      // React warns about scripts it renders in the browser, where they never run.
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }}
    />
  );
}
