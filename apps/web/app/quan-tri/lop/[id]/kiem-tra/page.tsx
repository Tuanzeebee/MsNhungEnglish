import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CheckRunner } from './CheckRunner';

export const metadata: Metadata = { title: 'Kiểm tra từ vựng' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/lop/[id]/kiem-tra'>) {
  // CheckRunner reads ?from&to&kind with useSearchParams, which needs a Suspense parent.
  return (
    <Suspense>
      {params.then(({ id }) => (
        <CheckRunner id={Number(id) > 0 ? Number(id) : -1} />
      ))}
    </Suspense>
  );
}
