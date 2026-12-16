import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookOverview } from './BookOverview';

export const metadata: Metadata = { title: 'Sách đề ETS' };

export default function Page({ params }: PageProps<'/quan-tri/nhap-de/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <BookOverview id={Number(id) || 0} />
      ))}
    </Suspense>
  );
}
