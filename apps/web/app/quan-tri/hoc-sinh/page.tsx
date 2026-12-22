import type { Metadata } from 'next';
import { StudentList } from './StudentList';

export const metadata: Metadata = { title: 'Học sinh' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <StudentList />;
}
