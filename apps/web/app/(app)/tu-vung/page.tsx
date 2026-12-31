import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AppPage } from '@/components/app/AppPage';
import { getVocabSets } from '@/lib/data';
import { VocabTrainer } from './VocabTrainer';

export const metadata: Metadata = {
  title: 'Học từ vựng mỗi ngày',
  description:
    'Flashcard từ vựng tiếng Anh theo chủ đề: phiên âm, ví dụ, phát âm và bài kiểm tra nhanh.',
  alternates: { canonical: '/tu-vung' },
};

async function Trainer() {
  return <VocabTrainer sets={await getVocabSets()} />;
}

export default function VocabPage() {
  return (
    <AppPage title="Từ vựng" intro="Kho từ vựng cộng đồng: chọn chủ đề bạn thích rồi học.">
      <p className="mb-5 text-[15px] text-body">
        Tìm từ cô giao ở lớp? Vào{' '}
        <Link href="/lop-cua-toi" className="font-bold text-brand underline">
          Lớp của tôi
        </Link>
        .
      </p>
      <Suspense fallback={<div className="h-[420px] rounded-2xl bg-gray-100 animate-pulse" />}>
        <Trainer />
      </Suspense>
    </AppPage>
  );
}
