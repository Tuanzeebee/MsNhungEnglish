import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DraftReview } from './DraftReview';

export const metadata: Metadata = { title: 'Duyệt đề nhập' };

export default function Page({ params }: PageProps<'/quan-tri/nhap-de/ban-nhap/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <DraftReview id={Number(id) || 0} />
      ))}
    </Suspense>
  );
}
