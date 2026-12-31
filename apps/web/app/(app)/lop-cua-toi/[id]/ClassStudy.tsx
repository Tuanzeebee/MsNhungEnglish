'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi, type Schemas, type VocabSet } from '@/lib/api';
import { LevelBadge } from '@/components/LevelFilter';
import { nextRange, ranges, withNext, type Range } from '@/lib/ranges';
import { VocabTrainer } from '../../tu-vung/VocabTrainer';

type View = Schemas['ClassView'];

const key = (r: Range) => `${r.from}-${r.to}`;

/** A class's word banks for its students: pick a topic, then a stretch (or all), and study it with the usual
 *  flashcards. */
export function ClassStudy({ id }: { id: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const chosen = params.get('doan');
  const [cls, setCls] = useState<View | null | undefined>(undefined);
  const [signedOut, setSignedOut] = useState(false);
  const [words, setWords] = useState<{ of: number; list: VocabSet['words'] | null }>(); // null = failed

  useEffect(() => {
    browserApi
      .GET('/v1/classes/{id}', { params: { path: { id } } })
      .then(({ data, response }) => {
        setSignedOut(response.status === 401);
        setCls(data ?? null);
      })
      .catch(() => setCls(null));
  }, [id]);

  const deck =
    cls?.vocab_sets.find((d) => d.id === Number(params.get('kho'))) ??
    cls?.vocab_sets.find((d) => d.id === cls.current_set_id) ??
    cls?.vocab_sets[0];
  const setId = deck?.id;
  useEffect(() => {
    if (!setId) return;
    let stale = false; // another topic was picked before this one arrived
    browserApi
      .GET('/v1/classes/{id}/vocab-sets/{setId}', { params: { path: { id, setId } } })
      .then(({ data }) => stale || setWords({ of: setId, list: data?.words ?? null }))
      .catch(() => stale || setWords({ of: setId, list: null }));
    return () => {
      stale = true;
    };
  }, [id, setId]);

  if (cls === undefined) return <div className="h-[420px] rounded-lg bg-gray-100 animate-pulse" />;
  if (signedOut)
    return (
      <div className="mx-auto max-w-[520px] rounded-2xl border border-gray-200 bg-white p-8 text-center">
        <p className="font-bold text-brand-ink">Đăng nhập để xem lớp của bạn.</p>
        <Link
          href={`/dang-nhap?next=${encodeURIComponent(pathname)}`}
          className="mt-6 inline-flex h-11 px-5 items-center rounded-md bg-brand text-white font-bold text-[15px]"
        >
          Đăng nhập
        </Link>
      </div>
    );
  if (cls === null)
    return (
      <div className="mx-auto max-w-[520px] rounded-2xl border border-gray-200 bg-white p-8 text-center">
        <p className="font-bold text-brand-ink">Không tìm thấy lớp.</p>
        <Link href="/lop-cua-toi" className="mt-4 inline-block font-bold text-brand">
          ← Lớp của tôi
        </Link>
      </div>
    );

  const heading = (
    <>
      <Link href="/lop-cua-toi" className="text-[15px] font-bold text-brand">
        ← Lớp của tôi
      </Link>
      <h1 className="mt-2 text-[26px] font-extrabold text-brand-ink">{cls.name}</h1>
    </>
  );
  if (!deck)
    return (
      <>
        {heading}
        <p className="mt-2 text-[15px] text-body">
          Cô chưa thêm kho từ nào cho lớp. Trong lúc chờ, bạn học ở{' '}
          <Link href="/tu-vung" className="font-bold text-brand underline">
            Từ vựng cộng đồng
          </Link>{' '}
          nhé.
        </p>
      </>
    );

  const list = words?.of === deck.id ? words.list : undefined;
  const total = list?.length ?? deck.word_count;
  const next = nextRange(deck.progress, cls.batch_size, total);
  const all = withNext(ranges(total, cls.batch_size), next);
  const current = chosen === 'all' ? null : (all.find((r) => key(r) === chosen) ?? next);
  const range = current ?? { from: 1, to: total };
  const set: VocabSet = {
    id: deck.id,
    slug: `${deck.id}:${current ? key(current) : 'all'}`,
    title: current ? `Từ ${current.from}–${current.to}` : 'Tất cả',
    icon: 'book',
    level: deck.level,
    is_sample: false,
    words: list?.slice(range.from - 1, range.to) ?? [],
  };
  const go = (query: string) => router.replace(`${pathname}?${query}`, { scroll: false });
  const pick = (doan: string) => go(`kho=${deck.id}&doan=${doan}`);

  return (
    <>
      {heading}
      {cls.vocab_sets.length > 1 && (
        <div
          role="tablist"
          aria-label="Chọn kho từ"
          className="mt-4 flex gap-3 overflow-x-auto pb-1 sm:grid sm:max-h-64 sm:grid-cols-2 sm:overflow-y-auto lg:grid-cols-3"
        >
          {cls.vocab_sets.map((d) => (
            <button
              key={d.id}
              role="tab"
              aria-selected={d.id === deck.id}
              onClick={() => go(`kho=${d.id}`)}
              className={`rounded-xl border-2 px-4 py-3 text-left max-sm:w-[240px] max-sm:shrink-0 ${d.id === deck.id ? 'border-brand bg-brand-sky' : 'border-gray-200 bg-white hover:border-brand/50'}`}
            >
              <b className="text-[16px] text-brand-ink wrap-anywhere">{d.title}</b>{' '}
              <LevelBadge level={d.level} />
              <span className="block text-[14px] text-body">
                {d.progress >= d.word_count
                  ? `Lớp đã học hết ${d.word_count} từ`
                  : `Lớp đã học ${d.progress}/${d.word_count} từ`}
                {d.id === cls.current_set_id && <b className="text-brand-ink"> · Đang học</b>}
              </span>
            </button>
          ))}
        </div>
      )}
      <h2 className="mt-5 text-[20px] font-extrabold text-brand-ink wrap-anywhere">{deck.title}</h2>
      <p className="text-[15px] text-body">
        Lớp đã học tới từ {deck.progress} / {total}.
        {next ? ` Lần tới cô kiểm từ ${next.from} đến ${next.to}.` : ' Lớp đã học hết kho từ này.'}
      </p>

      <div
        className="mt-5 flex gap-2 overflow-x-auto no-scrollbar pb-1"
        role="tablist"
        aria-label="Chọn đoạn từ"
      >
        {all.map((r) => {
          const upcoming = !!next && key(next) === key(r);
          const active = !!current && key(current) === key(r);
          return (
            <button
              key={key(r)}
              role="tab"
              aria-selected={active}
              onClick={() => pick(key(r))}
              className={`shrink-0 min-h-11 rounded-lg border-2 px-3 text-[15px] font-bold ${active ? 'border-brand bg-brand text-white' : upcoming ? 'border-brand-accent bg-white text-brand-ink' : r.to <= deck.progress ? 'border-gray-200 bg-gray-100 text-body' : 'border-gray-200 bg-white text-brand-ink'}`}
            >
              {r.from}–{r.to}
              {upcoming && (
                <span
                  className={`ml-1.5 text-[13px] ${active ? 'text-white' : 'text-brand-accent'}`}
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
          className={`shrink-0 min-h-11 rounded-lg border-2 px-3 text-[15px] font-bold ${!current ? 'border-brand bg-brand text-white' : 'border-gray-200 bg-white text-brand-ink'}`}
        >
          Xem hết
        </button>
      </div>

      <div className="mt-6">
        {list ? (
          <VocabTrainer key={set.slug} sets={[set]} />
        ) : list === null ? (
          <p role="alert" className="text-[15px] font-bold text-danger">
            Không tải được từ của kho này, bạn tải lại trang nhé.
          </p>
        ) : (
          <div className="h-[420px] rounded-lg bg-gray-100 animate-pulse" />
        )}
      </div>
    </>
  );
}
