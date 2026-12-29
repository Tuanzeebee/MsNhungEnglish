import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ClassDetail } from './ClassDetail';

export const metadata: Metadata = { title: 'Lớp học' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/lop/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <ClassDetail id={Number(id) > 0 ? Number(id) : -1} />
      ))}
    </Suspense>
  );
}
