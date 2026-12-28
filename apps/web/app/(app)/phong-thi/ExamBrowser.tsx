'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ExamCard } from '@/components/ExamCard';
import { Icon } from '@/components/Icon';
import { browserApi, type ExamSummary } from '@/lib/api';

// Filters by skill / level / title on the client (the list is small).
export function ExamBrowser({ exams: initial }: { exams: ExamSummary[] }) {
  // The server renders the public list; signed-in users also get members-only exams (ETS), so
  // refetch with the session cookie once mounted. /me goes first: it refreshes an expired session,
  // while /exams would quietly answer as for a guest.
  const [exams, setExams] = useState(initial);
  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(() => browserApi.GET('/v1/exams'))
      .then(({ data }) => data && setExams(data))
      .catch(() => {});
  }, []);
  const [skill, setSkill] = useState('');
  const [level, setLevel] = useState('');
  const [q, setQ] = useState(useSearchParams().get('q') ?? '');
  const skills = [...new Set(exams.map((e) => e.skill))];
  const levels = [...new Set(exams.map((e) => e.level))];
  const list = exams.filter(
    (e) =>
      (!skill || e.skill === skill) &&
      (!level || e.level === level) &&
      (!q || e.title.toLowerCase().includes(q.toLowerCase())),
  );

  const pills = (
    label: string,
    name: string,
    values: string[],
    value: string,
    set: (v: string) => void,
  ) => (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{label}</legend>
      <span className="w-[72px] text-[14px] font-bold text-body" aria-hidden="true">
        {label}
      </span>
      {['', ...values].map((v) => (
        <label
          key={v}
          className="inline-flex h-11 cursor-pointer items-center rounded-full border border-gray-300 bg-white px-4 text-[14px] font-bold text-brand-ink hover:border-brand has-checked:border-brand has-checked:bg-brand has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
        >
          <input
            type="radio"
            name={name}
            value={v}
            checked={value === v}
            onChange={() => set(v)}
            className="sr-only"
          />
          {v || 'Tất cả'}
        </label>
      ))}
    </fieldset>
  );

  return (
    <>
      <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div className="space-y-3">
          {pills('Kỹ năng', 'skill', skills, skill, setSkill)}
          {pills('Trình độ', 'level', levels, level, setLevel)}
        </div>
        <div className="relative lg:w-[280px]">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm tên đề thi..."
            aria-label="Tìm tên đề thi"
            className="h-11 w-full rounded-md border border-gray-300 bg-white pr-10 pl-4 text-[15px] focus:border-brand focus:outline-none"
          />
          <Icon
            name="search"
            className="absolute top-3.5 right-3.5 h-4 w-4 text-gray-400"
            strokeWidth={2}
          />
        </div>
      </div>
      <h2 className="sr-only">Đề thi miễn phí</h2>
      <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {list.map((e) => (
          <ExamCard key={e.id} exam={e} />
        ))}
      </div>
      {!list.length && <p className="mt-10 text-center text-body">Không tìm thấy đề phù hợp.</p>}
    </>
  );
}
