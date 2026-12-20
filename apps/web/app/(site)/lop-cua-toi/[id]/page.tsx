import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ClassStudy } from './ClassStudy';

export const metadata: Metadata = {
  title: 'Học từ vựng của lớp',
  robots: { index: false, follow: false },
};
// A per-student page under the site layout, whose Header reads usePathname(): render it per request.
export const instant = false;

export default function Page({ params }: PageProps<'/lop-cua-toi/[id]'>) {
  // ClassStudy keeps the chosen stretch in ?doan=, read with useSearchParams (needs a Suspense parent).
  return (
    <section className="px-4 py-10">
      <div className="mx-auto max-w-site">
        <Suspense fallback={<div className="h-[420px] rounded-lg bg-gray-50 animate-pulse" />}>
          {params.then(({ id }) => (
            <ClassStudy id={Number(id) > 0 ? Number(id) : -1} />
          ))}
        </Suspense>
      </div>
    </section>
  );
}
