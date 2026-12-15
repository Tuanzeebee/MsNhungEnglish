import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AttemptReview } from './AttemptReview';

export const metadata: Metadata = { title: 'Kết quả bài làm', robots: { index: false } };

export default function Page({ params }: PageProps<'/ket-qua/[id]'>) {
  return (
    <div className="bg-brand-soft min-h-screen flex flex-col">
      <Suspense>
        {params.then(({ id }) => (
          <AttemptReview id={Number(id) || 0} />
        ))}
      </Suspense>
    </div>
  );
}
