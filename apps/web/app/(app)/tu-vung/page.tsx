import type { Metadata } from 'next';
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
    <AppPage
      title="Từ vựng"
      intro="Chọn chủ đề, lật thẻ để xem nghĩa và nghe phát âm. Từ nào chưa chắc thì để vào nhóm cần ôn."
    >
      <Suspense fallback={<div className="h-[420px] rounded-2xl bg-gray-100 animate-pulse" />}>
        <Trainer />
      </Suspense>
    </AppPage>
  );
}
