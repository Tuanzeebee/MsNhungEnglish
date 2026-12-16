import type { Metadata } from 'next';
import { ExamAdmin } from './ExamAdmin';

export const metadata: Metadata = { title: 'Quản trị đề thi' };

export default function Page() {
  return <ExamAdmin />;
}
