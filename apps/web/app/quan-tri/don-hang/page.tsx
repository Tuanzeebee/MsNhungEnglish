import type { Metadata } from 'next';
import { Orders } from './Orders';

export const metadata: Metadata = { title: 'Đơn hàng' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <Orders />;
}
