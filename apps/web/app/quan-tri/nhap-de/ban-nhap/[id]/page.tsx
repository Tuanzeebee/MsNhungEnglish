import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Header } from '@/components/Header';
import { StaffOnly } from '../../../StaffOnly';
import { DraftReview } from './DraftReview';

export const metadata: Metadata = {
  title: 'Duyệt đề nhập',
  robots: { index: false, follow: false },
};

export default function Page({ params }: PageProps<'/quan-tri/nhap-de/ban-nhap/[id]'>) {
  return (
    <div className="bg-brand-soft min-h-screen">
      <Suspense>
        <Header />
        {params.then(({ id }) => (
          <StaffOnly next={`/quan-tri/nhap-de/ban-nhap/${id}`}>
            <DraftReview id={Number(id) || 0} />
          </StaffOnly>
        ))}
      </Suspense>
    </div>
  );
}
