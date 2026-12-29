import type { Metadata } from 'next';
import { RequestList } from './RequestList';

export const metadata: Metadata = { title: 'Yêu cầu của học sinh' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <RequestList />;
}
