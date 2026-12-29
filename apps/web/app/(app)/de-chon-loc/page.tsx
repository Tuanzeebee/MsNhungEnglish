import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppPage } from '@/components/app/AppPage';
import { getShop } from '@/lib/data';
import { Shop } from './Shop';

export const metadata: Metadata = {
  title: 'Đề chọn lọc',
  description:
    'Bộ đề do cô Nhung chọn lọc: làm bài có chấm điểm, xem lời giải từng câu ngay trên web.',
  alternates: { canonical: '/de-chon-loc' },
};

async function Exams() {
  return <Shop shop={await getShop()} />;
}

export default function Page() {
  return (
    <AppPage
      title="Đề chọn lọc"
      intro="Những đề cô Nhung chọn kỹ để ôn khảo sát và TOEIC. Mua một lần, làm bài có chấm điểm và xem lời giải từng câu."
    >
      <Suspense fallback={<div className="h-[420px] rounded-2xl bg-gray-100 animate-pulse" />}>
        <Exams />
      </Suspense>
    </AppPage>
  );
}
