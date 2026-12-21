'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { browserApi, errorText } from '@/lib/api';
import { STATUS, kindText, type ClassRequest } from '@/lib/class-requests';
import { primary } from '../lop/ClassList';

/** Fired after a decision so AdminShell refreshes its pending count. */
export const REQUESTS_CHANGED = 'class-requests-changed';

type Tab = 'pending' | 'done';

/** Students' requests to visit or move to another class: pending ones to decide, and the decided ones. */
export function RequestList() {
  const [tab, setTab] = useState<Tab>('pending');
  const [requests, setRequests] = useState<ClassRequest[] | null>(null);
  const [error, setError] = useState('');

  // Only the latest load may set the list, so a slow answer for the other tab never shows up here.
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    return browserApi
      .GET('/v1/manage/class-requests', {
        params: { query: tab === 'pending' ? { status: 'pending' } : {} },
      })
      .then(({ data }) => {
        if (n !== latest.current) return;
        setRequests((data ?? []).filter((r) => (tab === 'pending') === (r.status === 'pending')));
      })
      .catch(
        () => n === latest.current && setError('Không tải được yêu cầu, vui lòng tải lại trang.'),
      );
  }, [tab]);
  useEffect(() => {
    load();
  }, [load]);

  const tabs: [Tab, string][] = [
    ['pending', 'Đang chờ'],
    ['done', 'Đã xử lý'],
  ];

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <h1 className="text-[26px] font-extrabold text-brand-ink">Yêu cầu của học sinh</h1>
      <p className="mt-1 text-[14px] text-body">Học ghép một buổi hoặc chuyển hẳn sang lớp khác.</p>
      <div role="tablist" className="mt-6 flex gap-2">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              if (key === tab) return;
              setRequests(null);
              setTab(key);
            }}
            className={`h-10 px-5 rounded-full text-[14px] font-bold ${tab === key ? 'bg-brand text-white' : 'bg-white text-brand-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className="mt-4 text-[14px] font-bold text-red-600">{error}</p>}
      {requests === null ? (
        <div className="mt-6 h-40 rounded-2xl bg-white/70 animate-pulse" />
      ) : requests.length === 0 ? (
        <p className="mt-6 text-body">
          {tab === 'pending' ? 'Không có yêu cầu nào đang chờ.' : 'Chưa xử lý yêu cầu nào.'}
        </p>
      ) : (
        <ul className="mt-6 space-y-4">
          {requests.map((r) => (
            <RequestCard key={r.id} r={r} onDecided={load} />
          ))}
        </ul>
      )}
    </main>
  );
}

function RequestCard({ r, onDecided }: { r: ClassRequest; onDecided: () => void }) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(action: 'approve' | 'reject') {
    setBusy(true);
    setError('');
    const { error: err } = await browserApi.POST(`/v1/manage/class-requests/{id}/${action}`, {
      params: { path: { id: r.id } },
      body: { reply },
    });
    setBusy(false);
    if (err) return setError(errorText(err));
    window.dispatchEvent(new Event(REQUESTS_CHANGED));
    onDecided();
  }

  return (
    <li className="rounded-2xl bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="text-[16px] text-brand-ink">{r.user_name}</b>
        <span className={`rounded-full px-3 py-1 text-[12px] font-bold ${STATUS[r.status].tone}`}>
          {STATUS[r.status].label}
        </span>
      </div>
      <p className="mt-1 text-[14px] font-bold text-brand-ink">
        {kindText(r)} · {r.from_class_name ? `${r.from_class_name} → ` : 'Sang '}
        {r.to_class_name}
      </p>
      <p className="mt-1 text-[12px] text-body">
        Gửi lúc {new Date(r.created_at).toLocaleString('vi-VN')}
      </p>
      {r.message && <p className="mt-2 text-[14px] text-body">“{r.message}”</p>}
      {r.status === 'pending' ? (
        <div className="mt-4 space-y-3">
          <textarea
            aria-label={`Trả lời ${r.user_name}`}
            className="w-full rounded-md border border-gray-300 p-3 text-[14px] bg-white focus:outline-none focus:border-brand"
            rows={2}
            maxLength={1000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Lời nhắn cho học sinh (không bắt buộc)"
          />
          {error && <p className="text-[14px] font-bold text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} onClick={() => decide('approve')} className={primary}>
              Duyệt
            </button>
            <button
              disabled={busy}
              onClick={() => decide('reject')}
              className="h-10 px-5 rounded-md border border-gray-300 font-bold text-[14px] text-brand-ink disabled:opacity-50"
            >
              Từ chối
            </button>
          </div>
        </div>
      ) : (
        r.reply && (
          <p className="mt-2 rounded-lg bg-brand-soft px-3 py-2 text-[14px] text-brand-ink">
            <b>Đã trả lời:</b> {r.reply}
          </p>
        )
      )}
    </li>
  );
}
