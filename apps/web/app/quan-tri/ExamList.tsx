'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { Icon } from '@/components/Icon';
import { browserApi, type ExamSummary } from '@/lib/api';
import { vnd } from '@/lib/shop';
import { filterExams, type ExamFilter } from './list';
import { card, danger, field, outline, primary, rowBtn, useConfirm } from './ui';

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
  const { ask, dialog } = useConfirm();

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

  const remove = (e: ExamSummary) =>
    ask({
      title: 'Xóa đề này?',
      body: (
        <>
          <b className="text-brand-ink">“{e.title}”</b> sẽ biến mất khỏi danh sách và học viên không
          vào làm được nữa. Trang web không có nút lấy lại đề đã xóa.
        </>
      ),
      action: 'Xóa đề',
      run: async () => {
        const { error } = await browserApi.DELETE('/v1/exams/{id}', {
          params: { path: { id: e.id } },
        });
        if (error) return errorMessage(error);
        setExams((list) => list && list.filter((x) => x.id !== e.id));
      },
    });

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Quản lý đề</h1>
        <div className="flex flex-wrap gap-3 max-sm:w-full max-sm:*:flex-1">
          <Link href="/quan-tri/nhap-de" className={outline}>
            <Icon name="upload" /> Nhập đề từ file
          </Link>
          <Link href="/quan-tri/de/moi" className={primary}>
            <Icon name="plus" /> Tạo đề mới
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
          className={`${field} flex-1 min-w-[200px] max-sm:basis-full`}
        />
        <select
          value={filter.skill}
          onChange={(e) =>
            setFilter((f) => ({ ...f, skill: e.target.value as ExamFilter['skill'] }))
          }
          aria-label="Lọc theo kỹ năng"
          className={`${field} max-sm:flex-1`}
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
          className={`${field} max-sm:flex-1`}
        >
          {STATUS.map((s) => (
            <option key={s.v} value={s.v}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-[14px] font-semibold text-danger">
          {error}
        </p>
      )}

      <section className={`${card} mt-5 p-3 md:p-5`}>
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
            <ul className="mt-3 space-y-3">
              {shown.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-col gap-3 rounded-xl border border-gray-200 p-3 md:p-4 hover:border-brand/40 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[16px] font-bold leading-snug text-brand-ink wrap-anywhere">
                      {e.title}
                    </h2>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-body">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-bold ${e.published ? 'bg-tint-mint text-green-800' : 'bg-tint-peach text-brand-ink'}`}
                      >
                        {e.price_vnd > 0
                          ? e.published
                            ? 'Đang bán'
                            : 'Ngừng bán'
                          : e.published
                            ? 'Đã đăng'
                            : 'Nháp'}
                      </span>
                      {e.price_vnd > 0 && (
                        <span className="rounded-full bg-tint-blue px-2.5 py-0.5 font-bold text-brand-ink">
                          {vnd(e.price_vnd)}
                        </span>
                      )}
                      {e.is_sample && (
                        <span className="rounded-full bg-tint-cream px-2.5 py-0.5 font-bold text-tint-cream-ink">
                          Đề mẫu
                        </span>
                      )}
                      {e.skill} · {e.question_count} câu · {e.minutes} phút
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 max-sm:[&_svg]:hidden">
                    <Link href={`/quan-tri/de/${e.id}`} className={rowBtn}>
                      <Icon name="pencil" className="h-4 w-4" /> Sửa
                    </Link>
                    <Link href={`/lam-bai/${e.id}`} className={rowBtn}>
                      <Icon name="eye" className="h-4 w-4" /> Xem thử
                    </Link>
                    <Link href={`/quan-tri/ket-qua/${e.id}`} className={rowBtn}>
                      <Icon name="chart" className="h-4 w-4" /> Kết quả
                    </Link>
                    {/* Set apart from the everyday buttons, so it is not hit by mistake. */}
                    <button
                      type="button"
                      onClick={() => remove(e)}
                      aria-label={`Xóa đề ${e.title}`}
                      className={`${danger} ml-auto lg:ml-6`}
                    >
                      <Icon name="trash" className="h-4 w-4" /> Xóa
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {dialog}
    </main>
  );
}
