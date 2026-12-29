'use client';

import { useState } from 'react';
import { ClipPlayer } from '@/components/ClipPlayer';
import { formatTime, parseTime } from './review';

const input = 'h-11 w-[92px] rounded-md border border-gray-300 px-2 text-[14px] text-brand-ink';

/** Start/end of a listening section in the test audio (m:ss.s), with a play-the-clip button. */
export function AudioMarkEditor({
  audioUrl,
  startMs,
  endMs,
  onChange,
}: {
  audioUrl: string | null | undefined;
  startMs: number | null | undefined;
  endMs: number | null | undefined;
  onChange: (startMs: number, endMs: number) => void;
}) {
  const [start, setStart] = useState(formatTime(startMs));
  const [end, setEnd] = useState(formatTime(endMs));
  const [error, setError] = useState('');

  function commit(s: string, e: string) {
    if (!s.trim() && !e.trim()) return setError('');
    const a = parseTime(s);
    const b = parseTime(e);
    if (a == null || b == null || a >= b) {
      setError('Nhập dạng phút:giây (vd. 1:05.3), điểm đầu nhỏ hơn điểm cuối.');
      return;
    }
    setError('');
    if (a !== startMs || b !== endMs) onChange(a, b);
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-[13px] text-body">
        Bắt đầu
        <input
          className={`${input} block mt-1`}
          value={start}
          placeholder="0:00.0"
          onChange={(e) => setStart(e.target.value)}
          onBlur={() => commit(start, end)}
        />
      </label>
      <label className="text-[13px] text-body">
        Kết thúc
        <input
          className={`${input} block mt-1`}
          value={end}
          placeholder="0:00.0"
          onChange={(e) => setEnd(e.target.value)}
          onBlur={() => commit(start, end)}
        />
      </label>
      {audioUrl && startMs != null && endMs != null && (
        <ClipPlayer key={`${startMs}-${endMs}`} src={audioUrl} startMs={startMs} endMs={endMs} />
      )}
      {!audioUrl && <p className="text-[13px] text-body">Đề chưa có file audio.</p>}
      {error && (
        <p className="w-full text-[13px] text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
