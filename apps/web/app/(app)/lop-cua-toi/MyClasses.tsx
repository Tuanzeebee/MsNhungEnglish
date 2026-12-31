'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi, type Schemas } from '@/lib/api';
import { slotText } from '@/lib/schedule';
import { Timetable } from '@/components/Timetable';
import { ClassRequests } from './ClassRequests';

type ClassSummary = Schemas['ClassSummary'];

/** The signed-in student's classes, each a card that opens its flashcards. */
export function MyClasses() {
  const [classes, setClasses] = useState<ClassSummary[] | null | undefined>(undefined);
  const [student, setStudent] = useState(false); // only students may ask to visit or move (the API refuses staff)

  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => setStudent(data?.role === 'student'))
      .catch(() => {});
    browserApi
      .GET('/v1/me/classes')
      .then(({ data, response }) => setClasses(response.status === 401 ? null : (data ?? [])))
      .catch(() => setClasses([]));
  }, []);

  if (classes === undefined) return <div className="h-40 rounded-2xl bg-gray-100 animate-pulse" />;
  if (classes === null)
    return (
      <div className="mx-auto max-w-[520px] rounded-2xl border border-gray-200 bg-white p-8 text-center">
        <p className="font-bold text-brand-ink">Đăng nhập để xem lớp của bạn.</p>
        <Link
          href="/dang-nhap?next=/lop-cua-toi"
          className="mt-6 inline-flex h-11 px-5 items-center rounded-md bg-brand text-white font-bold text-[15px]"
        >
          Đăng nhập
        </Link>
      </div>
    );

  return (
    <>
      {student && <CodeForm />}
      {classes.length === 0 ? (
        <p className="text-center text-body">
          Bạn chưa vào lớp nào. Nhập mã lớp cô gửi ở trên, hoặc chờ cô thêm bạn vào lớp.
        </p>
      ) : (
        <>
          {classes.some((c) => c.slots.length > 0) && (
            <section className="mb-10">
              <h2 className="mb-4 text-[20px] font-extrabold text-brand-ink">
                Lịch học trong tuần
              </h2>
              <div className="rounded-2xl border border-gray-200 bg-white">
                <Timetable classes={classes} />
              </div>
            </section>
          )}
          <ClassCards classes={classes} />
        </>
      )}
      {student && <ClassRequests classes={classes} />}
    </>
  );
}

/** Type a class code by hand; the class link opens the same page. */
function CodeForm() {
  const router = useRouter();
  const [code, setCode] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/vao-lop/${encodeURIComponent(code.trim().toUpperCase())}`);
      }}
      className="mb-10 mx-auto flex max-w-[520px] flex-wrap items-center justify-center gap-3 rounded-2xl bg-brand-soft p-4"
    >
      <label htmlFor="ma-lop" className="text-[15px] font-bold text-brand-ink">
        Có mã lớp?
      </label>
      <input
        id="ma-lop"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        required
        pattern="\s*[A-Za-z0-9]{6}\s*"
        title="Mã lớp gồm 6 chữ và số"
        placeholder="Ví dụ K7M2QX"
        autoComplete="off"
        className="h-11 w-40 rounded-md border border-gray-300 bg-white px-3 text-[15px] uppercase placeholder:normal-case focus:outline-none focus:border-brand"
      />
      <button className="h-11 px-5 rounded-md bg-brand text-white font-bold text-[15px] hover:bg-brand-dark">
        Vào lớp
      </button>
    </form>
  );
}

/** The bank the class is on, and how many there are. */
function Studying({ cls }: { cls: ClassSummary }) {
  const deck = cls.vocab_sets.find((d) => d.id === cls.current_set_id);
  const n = cls.vocab_sets.length;
  if (!deck)
    return (
      <p className="mt-4 text-[15px] font-bold text-brand-ink">
        {n ? `Lớp đã học hết ${n} kho từ` : 'Cô chưa thêm kho từ'}
      </p>
    );
  return (
    <>
      <div className="mt-4 h-2 rounded-full bg-brand-sky overflow-hidden">
        <div
          className="h-full bg-brand rounded-full"
          style={{ width: `${(deck.progress / deck.word_count) * 100}%` }}
        />
      </div>
      <p className="mt-2 text-[15px] font-bold text-brand-ink wrap-anywhere">
        Đang học: {deck.title} · {deck.progress}/{deck.word_count} từ
      </p>
      {n > 1 && <p className="text-[15px] text-body">Lớp có {n} kho từ</p>}
    </>
  );
}

function ClassCards({ classes }: { classes: ClassSummary[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {classes.map((c) => (
        <Link
          key={c.id}
          href={`/lop-cua-toi/${c.id}`}
          className="block rounded-2xl border border-gray-200 bg-white bg-white p-5 hover:border-brand"
        >
          <b className="text-[18px] text-brand-ink">{c.name}</b>
          {c.visit && (
            <span className="ml-2 inline-block whitespace-nowrap align-middle rounded-full bg-tint-cream px-2 py-0.5 text-[13px] font-bold text-brand-ink">
              Học ghép hôm nay
            </span>
          )}
          <p className="mt-1 text-[15px] text-body">{slotText(c.slots) || 'Chưa có lịch học'}</p>
          <Studying cls={c} />
        </Link>
      ))}
    </div>
  );
}
