import type { Metadata } from 'next';
import { NewDeck } from './NewDeck';

export const metadata: Metadata = { title: 'Tạo kho từ' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <NewDeck />;
}
