import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExamResults } from './ExamResults';

export const metadata: Metadata = { title: 'Kết quả của học viên' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/ket-qua/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <ExamResults id={Number(id) || 0} />
      ))}
    </Suspense>
  );
}
