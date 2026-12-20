import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExamEditor } from '../ExamEditor';

export const metadata: Metadata = { title: 'Sửa đề' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/de/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <ExamEditor id={Number(id) > 0 ? Number(id) : -1} />
      ))}
    </Suspense>
  );
}
