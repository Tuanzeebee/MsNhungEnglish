import type { Metadata } from 'next';
import { ExamEditor } from '../ExamEditor';

export const metadata: Metadata = { title: 'Tạo đề mới' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <ExamEditor id={null} />;
}
