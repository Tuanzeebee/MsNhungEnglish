'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi, type Schemas, type VocabSet } from '@/lib/api';
import { nextRange, ranges, type Range } from '@/lib/ranges';
import { VocabTrainer } from '../../tu-vung/VocabTrainer';

type View = Schemas['ClassView'];

const key = (r: Range) => `${r.from}-${r.to}`;

/** A class's word bank for its students: pick a stretch (or all) and study it with the usual flashcards. */
export function ClassStudy({ id }: { id: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const chosen = useSearchParams().get('doan');
  const [cls, setCls] = useState<View | null | undefined>(undefined);

  useEffect(() => {
    browserApi
      .GET('/v1/classes/{id}', { params: { path: { id } } })
      .then(({ data }) => setCls(data ?? null))
      .catch(() => setCls(null));
  }, [id]);

  if (cls === undefined) return <div className="h-[420px] rounded-lg bg-gray-50 animate-pulse" />;
  if (cls === null)
    return (
      <div className="mx-auto max-w-[520px] rounded-2xl bg-brand-soft p-10 text-center">
        <p className="font-bold text-brand-ink">Không tìm thấy lớp.</p>
        <Link href="/lop-cua-toi" className="mt-4 inline-block font-bold text-brand">
          ← Lớp của tôi
        </Link>
      </div>
    );

  const total = cls.words.length;
  const all = ranges(total, cls.batch_size);
  const next = nextRange(cls.progress, cls.batch_size, total);
  const current =
    chosen === 'all'
      ? null
      : (all.find((r) => key(r) === chosen) ??
        (next ? all.find((r) => r.from === next.from) : null) ??
        null);
  const range = current ?? { from: 1, to: total };
  const set: VocabSet = {
    id: cls.id,
    slug: current ? key(current) : 'all',
    title: current ? `Từ ${current.from}–${current.to}` : 'Tất cả',
    icon: 'book',
    is_sample: false,
    words: cls.words.slice(range.from - 1, range.to),
  };
  const pick = (doan: string) => router.replace(`${pathname}?doan=${doan}`, { scroll: false });

  return (
    <>
      <Link href="/lop-cua-toi" className="text-[14px] font-bold text-brand">
        ← Lớp của tôi
      </Link>
      <h1 className="mt-2 text-[26px] font-extrabold text-brand-ink">{cls.name}</h1>
      <p className="text-[14px] text-body">
        Lớp đã học tới từ {cls.progress} / {total}.
        {next ? ` Buổi tới cô kiểm từ ${next.from} đến ${next.to}.` : ' Lớp đã học hết kho từ.'}
      </p>

      <div
        className="mt-5 flex gap-2 overflow-x-auto no-scrollbar pb-1"
        role="tablist"
        aria-label="Chọn đoạn từ"
      >
        {all.map((r) => {
          const upcoming = next?.from === r.from;
          const active = current?.from === r.from;
          return (
            <button
              key={r.from}
              role="tab"
              aria-selected={active}
              onClick={() => pick(key(r))}
              className={`shrink-0 rounded-lg border-2 px-3 py-2 text-[14px] font-bold ${active ? 'border-brand bg-brand text-white' : upcoming ? 'border-brand-accent text-brand-ink' : r.to <= cls.progress ? 'border-gray-200 text-body opacity-60' : 'border-gray-200 text-brand-ink'}`}
            >
              {r.from}–{r.to}
              {upcoming && (
                <span
                  className={`ml-1.5 text-[11px] ${active ? 'text-white' : 'text-brand-accent'}`}
                >
                  Sắp kiểm tra
                </span>
              )}
            </button>
          );
        })}
        <button
          role="tab"
          aria-selected={!current}
          onClick={() => pick('all')}
          className={`shrink-0 rounded-lg border-2 px-3 py-2 text-[14px] font-bold ${!current ? 'border-brand bg-brand text-white' : 'border-gray-200 text-brand-ink'}`}
        >
          Xem hết
        </button>
      </div>

      <div className="mt-6">
        <VocabTrainer key={set.slug} sets={[set]} />
      </div>
    </>
  );
}
