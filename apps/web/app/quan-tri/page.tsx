import type { Metadata } from 'next';
import { ExamList } from './ExamList';

export const metadata: Metadata = { title: 'Quản lý đề' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <ExamList />;
}
