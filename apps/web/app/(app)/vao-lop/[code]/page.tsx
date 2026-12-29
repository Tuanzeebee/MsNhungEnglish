import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppPage } from '@/components/app/AppPage';
import { JoinClass } from './JoinClass';

export const metadata: Metadata = {
  title: 'Vào lớp',
  robots: { index: false, follow: false },
};
// A per-student page under the app layout, whose menu reads usePathname(): render it per request.
export const instant = false;

export default function Page({ params }: PageProps<'/vao-lop/[code]'>) {
  return (
    <AppPage narrow>
      <Suspense>
        {params.then(({ code }) => (
          <JoinClass code={code} />
        ))}
      </Suspense>
    </AppPage>
  );
}
