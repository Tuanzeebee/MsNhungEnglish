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

  const radios = (name: string, values: string[], value: string, set: (v: string) => void) =>
    values.map((v) => (
      <label key={v} className="flex items-center gap-2 cursor-pointer">
        <input
          type="radio"
          name={name}
          value={v}
          checked={value === v}
          onChange={() => set(v)}
          className="accent-brand w-4 h-4"
        />
        {v}
      </label>
    ));

  return (
    <div className="grid md:grid-cols-[200px_1fr] gap-8">
      <aside className="space-y-5">
        <button
          onClick={() => {
            setSkill('');
            setLevel('');
          }}
          className="w-full text-left px-3 py-2 rounded-lg border border-brand bg-brand-soft font-bold text-[14px] text-brand-ink"
        >
          Tất cả đề
        </button>
        <div className="rounded-lg border border-gray-200 overflow-hidden">
          <p className="px-3 py-2.5 bg-gray-50 font-bold text-[14px] text-brand-ink">Kỹ năng</p>
          <div className="p-3 space-y-2 text-[14px] font-semibold text-brand-ink">
            {radios('skill', skills, skill, setSkill)}
          </div>
        </div>
        <div className="rounded-lg border border-gray-200 overflow-hidden">
          <p className="px-3 py-2.5 bg-gray-50 font-bold text-[14px] text-brand-ink">Trình độ</p>
          <div className="p-3 space-y-2 text-[14px] font-semibold text-brand-ink">
            {radios('level', levels, level, setLevel)}
          </div>
        </div>
      </aside>
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="text-[26px] font-extrabold text-brand-ink">Đề thi miễn phí</h2>
          <div className="relative sm:w-[260px]">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tìm tên đề thi..."
              aria-label="Tìm tên đề thi"
              className="w-full h-9 rounded-md border border-gray-200 pl-3 pr-9 text-[13px] focus:outline-none focus:border-brand"
            />
            <Icon
              name="search"
              className="w-4 h-4 absolute right-3 top-2.5 text-gray-400"
              strokeWidth={2}
            />
          </div>
        </div>
        <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {list.map((e) => (
            <ExamCard key={e.id} exam={e} />
          ))}
        </div>
        {!list.length && <p className="mt-10 text-center text-body">Không tìm thấy đề phù hợp.</p>}
      </div>
    </div>
  );
}
