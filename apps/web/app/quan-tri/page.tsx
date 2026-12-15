import type { Metadata } from 'next';
import { Header } from '@/components/Header';
import { ExamAdmin } from './ExamAdmin';

export const metadata: Metadata = {
  title: 'Quản trị đề thi',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <div className="bg-brand-soft min-h-screen">
      <Header />
      <ExamAdmin />
    </div>
  );
}
