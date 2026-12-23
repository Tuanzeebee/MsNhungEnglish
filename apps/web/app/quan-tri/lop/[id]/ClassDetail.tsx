'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { nextRange } from '@/lib/ranges';
import { slotText } from '@/lib/schedule';
import { ClassForm } from '../ClassForm';
import { Review } from '../Review';
import { JoinCode } from './JoinCode';
import { checkUrl } from '../styles';
import { card, danger, field, outline, primary, quiet, rowBtn, useConfirm } from '../../ui';

type Detail = Schemas['ClassDetail'];
type Member = Schemas['ClassMember'];

const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** One class for the teacher: settings, students, and (see ClassSessions) the in-class checks. */
export function ClassDetail({ id }: { id: number }) {
  const [cls, setCls] = useState<Detail | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/classes/{id}', { params: { path: { id } } })
        .then(({ data }) => setCls(data ?? null))
        .catch(() => {
          setError('Không tải được dữ liệu lớp, vui lòng tải lại trang.');
          setCls((c) => (c === undefined ? null : c));
        }),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (cls === undefined)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <div className="h-64 rounded-2xl bg-white/70 animate-pulse" />
      </main>
    );
  if (cls === null)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <p className="font-bold text-brand-ink">{error || 'Không tìm thấy lớp.'}</p>
        <Link href="/quan-tri/lop" className="mt-4 inline-block font-bold text-brand">
          ← Danh sách lớp
        </Link>
      </main>
    );

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri/lop" className="text-[14px] font-bold text-brand">
        ← Danh sách lớp
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-extrabold text-brand-ink">{cls.name}</h1>
          <p className="text-[14px] text-body">
            {cls.vocab_set_title} · {cls.batch_size} từ mỗi buổi
          </p>
          <p className="text-[14px] font-bold text-brand-ink">
            {slotText(cls.slots) || 'Chưa xếp lịch học'}
          </p>
        </div>
        <button onClick={() => setEditing(true)} className={outline}>
          <Icon name="pencil" className="h-4 w-4" />
          Sửa lớp, đổi lịch
        </button>
      </div>
      {error && <p className="mt-3 text-[14px] font-bold text-danger">{error}</p>}
      {editing && (
        <ClassForm
          cls={cls}
          onClose={(saved) => {
            setEditing(false);
            if (saved) load();
          }}
        />
      )}

      <JoinCode classId={cls.id} className={cls.name} code={cls.join_code} onChange={load} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Sessions cls={cls} onChange={load} onError={setError} />
        <Members cls={cls} onChange={load} onError={setError} />
      </div>
    </main>
  );
}

function Members({
  cls,
  onChange,
  onError,
}: {
  cls: Detail;
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Member[]>([]);
  const latest = useRef(0); // a slow answer for an older query must not replace a newer one

  useEffect(() => {
    const t = setTimeout(() => {
      const n = ++latest.current;
      browserApi
        .GET('/v1/manage/students', { params: { query: { q } } })
        .then(({ data }) => n === latest.current && setHits(data?.items ?? []))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const inClass = new Set(cls.members.map((m) => m.id));
  const path = (uid: number) => ({ params: { path: { id: cls.id, uid } } });

  async function add(uid: number) {
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}/members/{uid}', path(uid));
    if (error) return onError(errorText(error));
    onChange();
  }
  const { ask, dialog } = useConfirm();
  const remove = (m: Member) =>
    ask({
      title: 'Bỏ học sinh khỏi lớp?',
      body: (
        <>
          <b className="text-brand-ink">{m.name}</b> ({m.email}) sẽ không còn xem được lớp này. Tài
          khoản của bạn ấy vẫn còn, cô thêm lại lúc nào cũng được.
        </>
      ),
      action: 'Bỏ khỏi lớp',
      run: async () => {
        const { error } = await browserApi.DELETE(
          '/v1/manage/classes/{id}/members/{uid}',
          path(m.id),
        );
        if (error) return errorText(error);
        onChange();
      },
    });

  return (
    <section className={`${card} p-5 md:p-6`}>
      <h2 className="text-[18px] font-extrabold text-brand-ink">Học sinh ({cls.members.length})</h2>
      <ul className="mt-3 divide-y divide-gray-100">
        {cls.members.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <b className="block truncate text-[14px] text-brand-ink">{m.name}</b>
              <span className="block truncate text-[12px] text-body">{m.email}</span>
            </span>
            <button
              onClick={() => remove(m)}
              aria-label={`Bỏ ${m.name} khỏi lớp`}
              className={`${danger} shrink-0`}
            >
              Bỏ khỏi lớp
            </button>
          </li>
        ))}
        {cls.members.length === 0 && (
          <li className="py-2 text-[14px] text-body">Lớp chưa có học sinh.</li>
        )}
      </ul>

      <label className="mt-5 block text-[14px] font-bold text-brand-ink">
        Thêm học sinh
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm theo tên hoặc email"
          className={`${field} mt-1 w-full font-normal`}
        />
      </label>
      <ul className="mt-2 max-h-64 overflow-auto divide-y divide-gray-100">
        {hits
          .filter((h) => !inClass.has(h.id))
          .map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-brand-ink">{h.name}</span>
                <span className="block truncate text-[12px] text-body">{h.email}</span>
              </span>
              <button
                onClick={() => add(h.id)}
                aria-label={`Thêm ${h.name}`}
                className={`${rowBtn} shrink-0`}
              >
                <Icon name="plus" className="h-4 w-4" /> Thêm
              </button>
            </li>
          ))}
      </ul>
      {dialog}
    </section>
  );
}

/** Progress, the button that starts today's check, "Sửa mốc", and the history with its reopen buttons. */
function Sessions({
  cls,
  onChange,
  onError,
}: {
  cls: Detail;
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const next = nextRange(cls.progress, cls.batch_size, cls.word_count);
  const [fixing, setFixing] = useState(false);
  const [mark, setMark] = useState(cls.progress);

  async function saveMark() {
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}', {
      params: { path: { id: cls.id } },
      body: {
        name: cls.name,
        vocab_set_id: cls.vocab_set_id,
        batch_size: cls.batch_size,
        progress: mark,
      },
    });
    if (error) return onError(errorText(error));
    setFixing(false);
    onChange();
  }

  return (
    <section className={`${card} p-5 md:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] font-bold text-brand-ink">
          Đã học tới từ {cls.progress} / {cls.word_count}
        </p>
        {!fixing && (
          <button
            onClick={() => {
              setMark(cls.progress);
              setFixing(true);
            }}
            className={rowBtn}
          >
            <Icon name="pencil" className="h-4 w-4" /> Sửa mốc
          </button>
        )}
      </div>
      {fixing && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-[14px] font-bold text-brand-ink">
            Đã học tới từ số
            <input
              type="number"
              min={0}
              max={cls.word_count}
              value={mark}
              onChange={(e) => setMark(Number(e.target.value))}
              className={`${field} mt-1 block w-28 font-normal`}
            />
          </label>
          <button onClick={saveMark} className={primary}>
            Lưu mốc
          </button>
          <button onClick={() => setFixing(false)} className={quiet}>
            Hủy
          </button>
        </div>
      )}

      {next ? (
        <Link
          href={checkUrl(cls.id, next.from, next.to, 'normal')}
          className="mt-4 flex h-14 items-center justify-center rounded-xl bg-brand px-4 text-center text-[17px] font-extrabold text-white hover:bg-brand-dark"
        >
          Kiểm tra buổi này (từ {next.from} → {next.to})
        </Link>
      ) : (
        <p className="mt-4 rounded-xl bg-tint-mint p-4 text-[15px] font-bold text-brand-ink">
          Lớp đã học hết kho từ. Vẫn ôn lại được ở dưới.
        </p>
      )}

      <h2 className="mt-6 mb-1 text-[16px] font-extrabold text-brand-ink">Ôn lại / kiểm tra lại</h2>
      <Review key={cls.progress} cls={cls} />

      <h2 className="mt-6 text-[16px] font-extrabold text-brand-ink">Các buổi đã kiểm</h2>
      {cls.sessions.length === 0 ? (
        <p className="mt-2 text-[14px] text-body">Chưa có buổi nào.</p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-100">
          {cls.sessions.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]"
            >
              <span>
                <b className="text-brand-ink">
                  Từ {s.from} → {s.to}
                </b>{' '}
                <span className="text-body">
                  · {s.kind === 'makeup' ? 'Ôn lại' : 'Buổi thường'} ·{' '}
                  {when.format(new Date(s.ended_at))}
                </span>
              </span>
              <Link href={checkUrl(cls.id, s.from, s.to, 'makeup')} className={rowBtn}>
                <Icon name="eye" className="h-4 w-4" /> Mở lại
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
