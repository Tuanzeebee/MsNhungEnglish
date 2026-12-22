'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { browserApi, type Schemas } from '@/lib/api';
import { reviewChoices } from '@/lib/ranges';
import { checkUrl, field } from './styles';

type Detail = Schemas['ClassDetail'];

const outline =
  'flex min-h-11 items-center justify-center rounded-md border border-brand px-4 py-2 text-center text-[14px] font-bold text-brand hover:bg-brand-soft';

/** Check words again (absent students, a long review): one tap for the usual stretches, or any from–to.
 *  It runs as a "makeup" check, so the class's mark stays where it is. */
export function Review({ cls }: { cls: Detail }) {
  const { last, all } = reviewChoices(cls.progress, cls.sessions);
  // Kept as typed, so a box can be cleared before typing a new number.
  const [typed, setTyped] = useState({
    from: '1',
    to: String(cls.progress || Math.min(cls.batch_size, cls.word_count)),
  });
  const from = Number(typed.from);
  const to = Number(typed.to);
  const valid =
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 1 &&
    from <= to &&
    to <= cls.word_count;

  return (
    <div className="grid gap-3">
      <p className="text-[14px] text-body">
        Cho bạn vắng hoặc ôn bài cũ. Không làm thay đổi mốc của lớp.
      </p>
      {(last || all) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {last && (
            <Link href={checkUrl(cls.id, last.from, last.to, 'makeup')} className={outline}>
              Buổi trước ({last.from} → {last.to})
            </Link>
          )}
          {all && (
            <Link href={checkUrl(cls.id, all.from, all.to, 'makeup')} className={outline}>
              Từ đầu tới giờ ({all.from} → {all.to})
            </Link>
          )}
        </div>
      )}
      <div role="group" aria-label="Tự chọn đoạn" className="flex flex-wrap items-end gap-2">
        {(['from', 'to'] as const).map((k) => (
          <label key={k} className="text-[14px] font-bold text-brand-ink">
            {k === 'from' ? 'Từ số' : 'Đến số'}
            <input
              type="number"
              min={1}
              max={cls.word_count}
              value={typed[k]}
              onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))}
              className={`${field} mt-1 block h-11 w-24 font-normal`}
            />
          </label>
        ))}
        {valid && (
          <Link href={checkUrl(cls.id, from, to, 'makeup')} className={outline}>
            Mở đoạn này
          </Link>
        )}
      </div>
      {!valid && (
        <p role="alert" className="text-[14px] font-bold text-danger">
          Nhập đoạn từ 1 đến {cls.word_count}, số nhỏ trước.
        </p>
      )}
    </div>
  );
}

/** Review from a class card, without opening the class page first. */
export function ReviewDialog({
  id,
  name,
  onClose,
}: {
  id: number;
  name: string;
  onClose: () => void;
}) {
  const [cls, setCls] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    browserApi
      .GET('/v1/manage/classes/{id}', { params: { path: { id } } })
      .then(({ data }) => (data ? setCls(data) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [id]);

  return (
    <Modal title={`Ôn lại · ${name}`} onClose={onClose}>
      {cls ? (
        <Review cls={cls} />
      ) : failed ? (
        <p role="alert" className="text-[14px] font-bold text-danger">
          Không tải được dữ liệu lớp, vui lòng thử lại.
        </p>
      ) : (
        <div className="h-40 rounded-xl bg-brand-soft animate-pulse" />
      )}
      <div className="mt-4 text-right">
        <button onClick={onClose} className="h-11 px-4 text-[15px] font-bold text-body">
          Đóng
        </button>
      </div>
    </Modal>
  );
}
