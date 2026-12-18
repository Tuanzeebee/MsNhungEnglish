import type { Metadata } from 'next';
import { ExamAdmin } from './ExamAdmin';

export const metadata: Metadata = { title: 'Quản trị đề thi' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <ExamAdmin />;
}
