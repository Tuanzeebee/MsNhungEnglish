import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExamRunner } from './ExamRunner';

export const metadata: Metadata = { title: 'Làm bài thi thử' };

export default function Page({ params }: PageProps<'/lam-bai/[id]'>) {
  return (
    <div className="bg-brand-soft min-h-screen flex flex-col">
      <Suspense>
        {params.then(({ id }) => (
          <ExamRunner id={Number(id) || 0} />
        ))}
      </Suspense>
    </div>
  );
}
