'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { browserApi, type Schemas } from '@/lib/api';
import { formatDuration, scoreColor } from '@/lib/format';

// The signed-in user's attempts (GET /v1/me/attempts). Guests see a prompt to sign in.
export function AttemptHistory() {
  const [rows, setRows] = useState<Schemas['AttemptSummary'][] | null>(null);
  const [guest, setGuest] = useState(false);

  useEffect(() => {
    browserApi.GET('/v1/me/attempts').then(({ data, response }) => {
      if (response.status === 401) setGuest(true);
      setRows(data ?? []);
    });
  }, []);

  if (!rows) return <div className="h-20 rounded-lg bg-gray-100 animate-pulse" />;
  if (guest)
    return (
      <p className="text-body text-[14px] rounded-xl border border-gray-200 bg-white p-5">
        <Link href="/dang-nhap?next=/phong-thi" className="font-bold text-brand underline">
          Đăng nhập
        </Link>{' '}
        để lưu và xem lại lịch sử làm bài.
      </p>
    );
  if (!rows.length)
    return (
      <p className="text-body text-[14px] rounded-xl border border-gray-200 bg-white p-5">
        Bạn chưa làm đề nào. Chọn một đề ở trên để bắt đầu nhé!
      </p>
    );

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-[14px]">
        <thead className="bg-gray-50 text-left text-brand-ink">
          <tr>
            <th className="p-3">Đề thi</th>
            <th className="p-3">Điểm</th>
            <th className="p-3">Thời gian làm</th>
            <th className="p-3">Ngày</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 20).map((r) => (
            <tr key={r.id} className="border-t border-gray-100">
              <td className="p-3 font-semibold text-brand-ink">
                <Link href={`/ket-qua/${r.id}`} className="hover:text-brand hover:underline">
                  {r.exam_title}
                </Link>
              </td>
              <td className="p-3">
                <span className={`font-extrabold ${scoreColor(r.correct, r.total)}`}>
                  {r.correct}/{r.total}
                </span>
              </td>
              <td className="p-3 text-body">{formatDuration(r.duration_seconds)}</td>
              <td className="p-3 text-body">{new Date(r.submitted_at).toLocaleString('vi-VN')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
