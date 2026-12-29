'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { STATUS, kindText, localToday, type ClassRequest } from '@/lib/class-requests';

type ClassSummary = Schemas['ClassSummary'];
type Entry = Schemas['ClassDirectoryEntry'];

const field =
  'h-11 w-full rounded-md border border-gray-300 px-3 text-[15px] bg-white focus:outline-none focus:border-brand';

/** The student's "visit another class / move to it" form and their past requests. */
export function ClassRequests({ classes }: { classes: ClassSummary[] }) {
  const [requests, setRequests] = useState<ClassRequest[] | null>(null);
  const [open, setOpen] = useState(false);

  // Only the latest load may set the list: the load at mount can answer after the one that follows a send.
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    return browserApi
      .GET('/v1/me/class-requests')
      .then(({ data }) => n === latest.current && setRequests(data ?? []))
      .catch(() => n === latest.current && setRequests([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="mt-12" aria-labelledby="yeu-cau">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="yeu-cau" className="text-[20px] font-extrabold text-brand-ink">
          Học ghép / chuyển lớp
        </h2>
        {!open && (
          <button
            onClick={() => setOpen(true)}
            className="h-11 px-5 rounded-md bg-brand text-white font-bold text-[15px] hover:bg-brand-dark"
          >
            Xin học ghép / chuyển lớp
          </button>
        )}
      </div>
      {open && (
        <RequestForm
          classes={classes}
          onClose={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            load();
          }}
        />
      )}
      {requests === null ? (
        <div className="mt-4 h-20 rounded-2xl bg-gray-100 animate-pulse" />
      ) : requests.length === 0 ? (
        <p className="mt-4 text-[15px] text-body">Bạn chưa gửi yêu cầu nào.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="rounded-2xl border border-gray-200 bg-white bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-brand-ink">
                  {kindText(r)} · lớp {r.to_class_name}
                </b>
                <span
                  className={`rounded-full px-3 py-1 text-[13px] font-bold ${STATUS[r.status].tone}`}
                >
                  {STATUS[r.status].label}
                </span>
              </div>
              {r.from_class_name && (
                <p className="mt-1 text-[14px] text-body">Từ lớp {r.from_class_name}</p>
              )}
              {r.message && <p className="mt-2 text-[15px] text-body">“{r.message}”</p>}
              {r.reply && (
                <p className="mt-2 rounded-lg bg-brand-soft px-3 py-2 text-[15px] text-brand-ink">
                  <b>Cô trả lời:</b> {r.reply}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RequestForm({
  classes,
  onClose,
  onSent,
}: {
  classes: ClassSummary[];
  onClose: () => void;
  onSent: () => void;
}) {
  const [directory, setDirectory] = useState<Entry[]>([]);
  // A class visited today is not one the student studies in: it can be a target, never the class they leave.
  const own = classes.filter((c) => !c.visit);
  const [from, setFrom] = useState<number | null>(own[0]?.id ?? null);
  const [to, setTo] = useState<number | null>(null);
  const [kind, setKind] = useState<'visit' | 'transfer'>('visit');
  const [day, setDay] = useState(localToday);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    browserApi.GET('/v1/class-directory').then(({ data }) => setDirectory(data ?? []));
  }, []);

  const mine = new Set(own.map((c) => c.id));
  const targets = directory.filter((c) => !mine.has(c.id));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!to) return setError('Chọn lớp muốn vào.');
    setSending(true);
    setError('');
    const { error: err } = await browserApi.POST('/v1/me/class-requests', {
      body: {
        to_class_id: to,
        from_class_id: from,
        kind,
        visit_date: kind === 'visit' ? day : null,
        message,
      },
    });
    setSending(false);
    if (err) return setError(errorText(err));
    onSent();
  }

  return (
    <form
      onSubmit={submit}
      className="mt-4 rounded-2xl bg-white border-2 border-brand-sky p-5 space-y-4"
    >
      {own.length >= 2 && (
        <label className="block text-[15px] font-bold text-brand-ink">
          Lớp đang học
          <select
            className={`${field} mt-1`}
            value={from ?? ''}
            onChange={(e) => setFrom(Number(e.target.value))}
          >
            {own.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-[15px] font-bold text-brand-ink">
        Lớp muốn vào
        <select
          className={`${field} mt-1`}
          value={to ?? ''}
          onChange={(e) => setTo(e.target.value ? Number(e.target.value) : null)}
          required
        >
          <option value="">Chọn lớp</option>
          {targets.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="text-[15px] text-brand-ink">
        <legend className="font-bold">Bạn muốn</legend>
        <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="kind"
              checked={kind === 'visit'}
              onChange={() => setKind('visit')}
            />
            Học ghép 1 buổi
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="kind"
              checked={kind === 'transfer'}
              onChange={() => setKind('transfer')}
            />
            Chuyển hẳn sang lớp này
          </label>
        </div>
      </fieldset>
      {kind === 'visit' && (
        <label className="block text-[15px] font-bold text-brand-ink">
          Ngày học ghép
          <input
            type="date"
            className={`${field} mt-1`}
            min={localToday()}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            required
          />
        </label>
      )}
      <label className="block text-[15px] font-bold text-brand-ink">
        Lời nhắn cho cô
        <textarea
          className="mt-1 w-full rounded-md border border-gray-300 p-3 text-[15px] bg-white focus:outline-none focus:border-brand"
          rows={3}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ví dụ: Tối thứ 4 em bận, em xin học ghép lớp này 1 buổi ạ."
        />
      </label>
      {error && (
        <p role="alert" className="text-[15px] font-bold text-red-600">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={sending}
          className="h-11 px-5 rounded-md bg-brand text-white font-bold text-[15px] hover:bg-brand-dark disabled:opacity-50"
        >
          Gửi yêu cầu
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-11 px-5 rounded-md border border-gray-300 font-bold text-[15px] text-brand-ink"
        >
          Huỷ
        </button>
      </div>
    </form>
  );
}
