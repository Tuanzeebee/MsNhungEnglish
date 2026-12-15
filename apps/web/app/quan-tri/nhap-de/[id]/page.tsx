import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Header } from '@/components/Header';
import { StaffOnly } from '../../StaffOnly';
import { BookOverview } from './BookOverview';

export const metadata: Metadata = {
  title: 'Sách đề ETS',
  robots: { index: false, follow: false },
};

export default function Page({ params }: PageProps<'/quan-tri/nhap-de/[id]'>) {
  return (
    <div className="bg-brand-soft min-h-screen">
      {/* Header reads usePathname(), which is runtime data on a dynamic route. */}
      <Suspense>
        <Header />
        {params.then(({ id }) => (
          <StaffOnly next={`/quan-tri/nhap-de/${id}`}>
            <BookOverview id={Number(id) || 0} />
          </StaffOnly>
        ))}
      </Suspense>
    </div>
  );
}
