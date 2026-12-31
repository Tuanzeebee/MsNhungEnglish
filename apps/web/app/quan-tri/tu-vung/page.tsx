import type { Metadata } from 'next';
import { DeckList } from './DeckList';

export const metadata: Metadata = { title: 'Kho từ vựng' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <DeckList />;
}
