import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookOverview } from './BookOverview';

export const metadata: Metadata = { title: 'Sách đề đã tải lên' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/nhap-de/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <BookOverview id={Number(id) || 0} />
      ))}
    </Suspense>
  );
}
