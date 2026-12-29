import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppPage } from '@/components/app/AppPage';
import { ClassStudy } from './ClassStudy';

export const metadata: Metadata = {
  title: 'Học từ vựng của lớp',
  robots: { index: false, follow: false },
};
// A per-student page under the app layout, whose menu reads usePathname(): render it per request.
export const instant = false;

export default function Page({ params }: PageProps<'/lop-cua-toi/[id]'>) {
  // ClassStudy keeps the chosen stretch in ?doan=, read with useSearchParams (needs a Suspense parent).
  return (
    <AppPage>
      <Suspense fallback={<div className="h-[420px] rounded-2xl bg-gray-100 animate-pulse" />}>
        {params.then(({ id }) => (
          <ClassStudy id={Number(id) > 0 ? Number(id) : -1} />
        ))}
      </Suspense>
    </AppPage>
  );
}
