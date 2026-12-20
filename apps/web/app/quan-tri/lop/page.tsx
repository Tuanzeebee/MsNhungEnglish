import type { Metadata } from 'next';
import { ClassList } from './ClassList';

export const metadata: Metadata = { title: 'Lớp học' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <ClassList />;
}
