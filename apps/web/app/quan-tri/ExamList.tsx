'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type ExamSummary } from '@/lib/api';
import { filterExams, type ExamFilter } from './list';

const field =
  'h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';
const STATUS: { v: ExamFilter['status']; label: string }[] = [
  { v: 'all', label: 'Mọi trạng thái' },
  { v: 'published', label: 'Đã đăng' },
  { v: 'draft', label: 'Nháp' },
];

/** The teacher's exam list: search, filter, and a link to each exam's own editor page. */
export function ExamList() {
  const [exams, setExams] = useState<ExamSummary[] | null>(null);
  const [filter, setFilter] = useState<ExamFilter>({ q: '', skill: 'all', status: 'all' });
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<number | null>(null);

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/exams')
        .then(({ data }) => setExams(data ?? []))
        .catch(() => setError('Không tải được danh sách đề, vui lòng tải lại trang.')),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const skills = useMemo(() => [...new Set((exams ?? []).map((e) => e.skill))], [exams]);
  const shown = useMemo(() => filterExams(exams ?? [], filter), [exams, filter]);

  async function remove(id: number) {
    if (deleting !== id) return setDeleting(id); // first click asks, second click deletes
    setDeleting(null);
    const { error } = await browserApi.DELETE('/v1/exams/{id}', { params: { path: { id } } });
    if (error) return setError(errorMessage(error));
    load();
  }

  const badges = (e: ExamSummary) => (
    <>
      <span className={`font-bold ${e.published ? 'text-green-700' : 'text-amber-600'}`}>
        {e.published ? 'Đã đăng' : 'Nháp'}
      </span>
      {e.is_sample && <span className="ml-2 font-bold text-tint-cream-ink">Đề mẫu</span>}
    </>
  );
  const actions = (e: ExamSummary) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-bold">
      <Link href={`/quan-tri/de/${e.id}`} className="text-brand">
        Sửa
      </Link>
      <Link href={`/lam-bai/${e.id}`} className="text-brand">
        Xem thử
      </Link>
      <Link href={`/quan-tri/ket-qua/${e.id}`} className="text-brand">
        Kết quả
      </Link>
      <button
        type="button"
        onClick={() => remove(e.id)}
        onBlur={() => setDeleting(null)}
        className="text-red-600"
      >
        {deleting === e.id ? 'Bấm lần nữa để xóa' : 'Xóa'}
      </button>
    </div>
  );

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Quản lý đề</h1>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/quan-tri/nhap-de"
            className="h-10 px-5 inline-flex items-center rounded-md border border-brand text-brand font-bold text-[14px] hover:bg-brand-soft"
          >
            Nhập đề từ file
          </Link>
          <Link
            href="/quan-tri/de/moi"
            className="h-10 px-5 inline-flex items-center rounded-md bg-brand text-white font-extrabold text-[14px] hover:bg-brand-dark"
          >
            + Tạo đề mới
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <input
          type="search"
          value={filter.q}
          onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))}
          placeholder="Tìm theo tên đề"
          aria-label="Tìm theo tên đề"
          className={`${field} flex-1 min-w-[200px]`}
        />
        <select
          value={filter.skill}
          onChange={(e) =>
            setFilter((f) => ({ ...f, skill: e.target.value as ExamFilter['skill'] }))
          }
          aria-label="Lọc theo kỹ năng"
          className={field}
        >
          <option value="all">Mọi kỹ năng</option>
          {skills.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          value={filter.status}
          onChange={(e) =>
            setFilter((f) => ({ ...f, status: e.target.value as ExamFilter['status'] }))
          }
          aria-label="Lọc theo trạng thái"
          className={field}
        >
          {STATUS.map((s) => (
            <option key={s.v} value={s.v}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-[14px] font-semibold text-red-600">
          {error}
        </p>
      )}

      <section className="mt-5 bg-white rounded-2xl shadow-sm p-5">
        {exams === null ? (
          <div className="h-40 rounded-xl bg-brand-soft animate-pulse" />
        ) : shown.length === 0 ? (
          <p className="py-8 text-center text-[14px] text-body">
            {exams.length === 0
              ? 'Chưa có đề nào. Bấm Tạo đề mới để bắt đầu.'
              : 'Không có đề nào khớp.'}
          </p>
        ) : (
          <>
            <p className="text-[13px] text-body">
              {shown.length} / {exams.length} đề
            </p>
            <table className="mt-3 hidden md:table w-full text-[14px]">
              <thead>
                <tr className="border-b border-gray-200 text-left text-[13px] text-body">
                  <th className="py-2 pr-3 font-bold">Tên đề</th>
                  <th className="py-2 pr-3 font-bold">Kỹ năng</th>
                  <th className="py-2 pr-3 font-bold">Số câu</th>
                  <th className="py-2 pr-3 font-bold">Thời gian</th>
                  <th className="py-2 pr-3 font-bold">Trạng thái</th>
                  <th className="py-2 font-bold">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id} className="border-b border-gray-100 align-top">
                    <td className="py-3 pr-3 font-bold text-brand-ink">{e.title}</td>
                    <td className="py-3 pr-3">{e.skill}</td>
                    <td className="py-3 pr-3">{e.question_count}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">{e.minutes} phút</td>
                    <td className="py-3 pr-3 whitespace-nowrap text-[13px]">{badges(e)}</td>
                    <td className="py-3">{actions(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="mt-3 md:hidden space-y-3">
              {shown.map((e) => (
                <li key={e.id} className="rounded-lg border border-gray-200 p-3">
                  <p className="font-bold text-[15px] text-brand-ink leading-snug">{e.title}</p>
                  <p className="mt-1 text-[13px] text-body">
                    {e.skill} · {e.question_count} câu · {e.minutes} phút · {badges(e)}
                  </p>
                  <div className="mt-2">{actions(e)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
