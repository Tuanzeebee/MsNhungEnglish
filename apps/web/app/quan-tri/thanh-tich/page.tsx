import type { Metadata } from 'next';
import { ShowcaseAdmin } from '../gioi-thieu/ShowcaseAdmin';

export const metadata: Metadata = { title: 'Thành tích học viên' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <ShowcaseAdmin kind="student" />;
}
