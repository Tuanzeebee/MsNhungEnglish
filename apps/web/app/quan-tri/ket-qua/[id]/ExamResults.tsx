'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { card, rowBtn } from '../../ui';
import { browserApi, type Schemas } from '@/lib/api';
import { formatDuration, scoreColor } from '@/lib/format';

type Attempt = Schemas['ExamAttempt'];

const STATUS: Record<Attempt['status'], string> = {
  submitted: 'Đã nộp',
  running: 'Đang làm',
  expired: 'Không nộp',
};

function modeLabel(a: Attempt) {
  return a.mode === 'practice' ? `Ôn luyện Part ${(a.parts ?? []).join(', ')}` : 'Thi thật';
}

/** Who took one exam: every student attempt with its score. A submitted row opens the full result. */
export function ExamResults({ id }: { id: number }) {
  const [data, setData] = useState<Schemas['ExamAttempts'] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    browserApi
      .GET('/v1/manage/exams/{id}/attempts', { params: { path: { id } } })
      .then(({ data, response }) =>
        data
          ? setData(data)
          : setError(
              response.status === 404 ? 'Không tìm thấy đề này.' : 'Không tải được kết quả.',
            ),
      )
      .catch(() => setError('Không tải được kết quả, vui lòng tải lại trang.'));
  }, [id]);

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri" className="text-[14px] text-brand font-bold">
        ← Quản lý đề
      </Link>
      <h1 className="mt-3 text-[26px] font-extrabold text-brand-ink">Kết quả của học viên</h1>
      {error && (
        <p className="mt-4 text-[14px] text-danger" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <div className="mt-6 h-40 rounded-2xl bg-white/70 animate-pulse" />}
      {data && (
        <>
          <p className="mt-1 text-[15px] text-body">
            {data.exam_title} · {data.attempts.length} lượt làm
          </p>
          {data.attempts.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-gray-200 bg-white p-6 text-[14px] text-body">
              Chưa có học viên nào làm đề này.
            </p>
          ) : (
            <>
              {/* Phones: one card per attempt, the table would be cut off. */}
              <ul className="mt-6 space-y-3 md:hidden">
                {data.attempts.map((a) => (
                  <li key={a.id} className={`${card} p-4 text-[14px]`}>
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0">
                        <b className="block text-[15px] text-brand-ink wrap-anywhere">
                          {a.student_name}
                        </b>
                        <span className="block text-[13px] text-body wrap-anywhere">
                          {a.student_email}
                        </span>
                      </p>
                      <Score a={a} />
                    </div>
                    <p className="mt-2 text-body">
                      {modeLabel(a)} · {STATUS[a.status]}
                      {a.duration_seconds != null && ` · ${formatDuration(a.duration_seconds)}`}
                      <br />
                      {new Date(a.submitted_at ?? a.started_at).toLocaleString('vi-VN')}
                    </p>
                    {a.status === 'submitted' && (
                      <Link
                        href={`/ket-qua/${a.id}`}
                        aria-label={`Xem bài của ${a.student_name}`}
                        className={`${rowBtn} mt-3 w-full`}
                      >
                        <Icon name="eye" className="h-4 w-4" /> Xem bài
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              <div className={`${card} relative mt-6 overflow-x-auto max-md:hidden`}>
                <table className="w-full min-w-[760px] text-[14px]">
                  <thead className="bg-gray-50 text-left text-brand-ink">
                    <tr>
                      {[
                        'Học viên',
                        'Chế độ',
                        'Điểm',
                        'Thời gian làm',
                        'Ngày',
                        'Trạng thái',
                        '',
                      ].map((h) => (
                        <th key={h} className="p-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.attempts.map((a) => (
                      <tr key={a.id} className="border-t border-gray-100">
                        <td className="p-3">
                          {a.status === 'submitted' ? (
                            <Link
                              href={`/ket-qua/${a.id}`}
                              className="font-bold text-brand hover:underline"
                            >
                              {a.student_name}
                            </Link>
                          ) : (
                            <span className="font-bold text-brand-ink">{a.student_name}</span>
                          )}
                          <span className="block text-[12px] text-body">{a.student_email}</span>
                        </td>
                        <td className="p-3 text-brand-ink">{modeLabel(a)}</td>
                        <td className="p-3">
                          <Score a={a} />
                        </td>
                        <td className="p-3 text-body">
                          {a.duration_seconds != null ? formatDuration(a.duration_seconds) : '–'}
                        </td>
                        <td className="p-3 text-body">
                          {new Date(a.submitted_at ?? a.started_at).toLocaleString('vi-VN')}
                        </td>
                        <td className="p-3 text-brand-ink">{STATUS[a.status]}</td>
                        <td className="p-3 text-right">
                          {a.status === 'submitted' && (
                            <Link
                              href={`/ket-qua/${a.id}`}
                              aria-label={`Xem bài của ${a.student_name}`}
                              className={`${rowBtn} whitespace-nowrap`}
                            >
                              <Icon name="eye" className="h-4 w-4" /> Xem bài
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}

function Score({ a }: { a: { correct?: number | null; total?: number | null } }) {
  if (a.correct == null || a.total == null) return <>–</>;
  return (
    <span className={`font-extrabold ${scoreColor(a.correct, a.total)}`}>
      {a.correct}/{a.total}
    </span>
  );
}
