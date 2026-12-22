import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JoinClass } from './JoinClass';

export const metadata: Metadata = {
  title: 'Vào lớp',
  robots: { index: false, follow: false },
};
// A per-student page under the site layout, whose Header reads usePathname(): render it per request.
export const instant = false;

export default function Page({ params }: PageProps<'/vao-lop/[code]'>) {
  return (
    <section className="bg-brand-soft px-4 py-14 min-h-[60vh]">
      <Suspense>
        {params.then(({ code }) => (
          <JoinClass code={code} />
        ))}
      </Suspense>
    </section>
  );
}
