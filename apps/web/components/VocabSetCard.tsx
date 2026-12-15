import Link from 'next/link';
import type { VocabSet } from '@/lib/api';
import { Icon } from './Icon';

export function VocabSetCard({ set }: { set: VocabSet }) {
  return (
    <Link
      href={`/tu-vung?set=${set.slug}`}
      className="group rounded-xl border border-gray-200 hover:border-brand hover:shadow-md transition p-6 flex items-center gap-4"
    >
      <span className="w-14 h-14 rounded-xl bg-brand-sky text-brand grid place-items-center">
        <Icon name={set.icon} className="w-7 h-7" />
      </span>
      <span className="flex-1">
        <b className="block text-[17px] text-brand-ink">{set.title}</b>
        <span className="text-[13px] text-body">{set.words.length} từ · Flashcard + Quiz</span>
      </span>
      <span className="text-brand group-hover:translate-x-1 transition">
        <Icon name="chevronRight" className="w-5 h-5" />
      </span>
    </Link>
  );
}
