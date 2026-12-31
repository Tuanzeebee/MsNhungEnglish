'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { browserApi, type Schemas } from '@/lib/api';
import { nextRange, reviewChoices } from '@/lib/ranges';
import { checkUrl } from './styles';
import { field, outline, primary, quiet } from '../ui';

type Detail = Schemas['ClassDetail'];
type Deck = Schemas['ClassDeck'];

/** Check words of one bank again (absent students, a long review): one tap for the usual stretches, or any from–to.
 *  It runs as a "makeup" check, so the class's mark stays where it is. */
export function Review({ cls, deck }: { cls: Detail; deck: Deck }) {
  const { last, all } = reviewChoices(
    deck.progress,
    cls.sessions.filter((s) => s.vocab_set_id === deck.id),
  );
  // Kept as typed, so a box can be cleared before typing a new number.
  const [typed, setTyped] = useState({
    from: '1',
    to: String(deck.progress || Math.min(cls.batch_size, deck.word_count)),
  });
  const from = Number(typed.from);
  const to = Number(typed.to);
  const valid =
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 1 &&
    from <= to &&
    to <= deck.word_count;

  return (
    <div className="grid gap-3">
      <p className="text-[14px] text-body">
        Cho bạn vắng hoặc ôn bài cũ. Không làm thay đổi mốc của lớp.
      </p>
      {(last || all) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {last && (
            <Link
              href={checkUrl(cls.id, deck.id, last.from, last.to, 'makeup')}
              className={outline}
            >
              Buổi trước ({last.from} → {last.to})
            </Link>
          )}
          {all && (
            <Link href={checkUrl(cls.id, deck.id, all.from, all.to, 'makeup')} className={outline}>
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
              max={deck.word_count}
              value={typed[k]}
              onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))}
              className={`${field} mt-1 block h-11 w-24 font-normal`}
            />
          </label>
        ))}
        {valid && (
          <Link href={checkUrl(cls.id, deck.id, from, to, 'makeup')} className={outline}>
            Mở đoạn này
          </Link>
        )}
      </div>
      {!valid && (
        <p role="alert" className="text-[14px] font-bold text-danger">
          Nhập đoạn từ 1 đến {deck.word_count}, số nhỏ trước.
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
  const [picked, setPicked] = useState(0);

  useEffect(() => {
    browserApi
      .GET('/v1/manage/classes/{id}', { params: { path: { id } } })
      .then(({ data }) => (data ? setCls(data) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [id]);

  const deck =
    cls?.vocab_sets.find((d) => d.id === (picked || cls.current_set_id)) ?? cls?.vocab_sets[0];
  const next = cls && deck && nextRange(deck.progress, cls.batch_size, deck.word_count);

  return (
    <Modal title={`Kiểm tra từ vựng · ${name}`} onClose={onClose}>
      {cls && deck ? (
        <div className="mt-4 grid gap-4">
          <label className="text-[14px] font-bold text-brand-ink">
            Kho từ
            <select
              value={deck.id}
              onChange={(e) => setPicked(Number(e.target.value))}
              className={`${field} mt-1 w-full font-normal`}
            >
              {cls.vocab_sets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} (đã học {d.progress}/{d.word_count})
                </option>
              ))}
            </select>
          </label>
          {next && (
            <Link
              href={checkUrl(cls.id, deck.id, next.from, next.to, 'normal')}
              className={primary}
            >
              Kiểm tra buổi này (từ {next.from} → {next.to})
            </Link>
          )}
          <h3 className="text-[16px] font-extrabold text-brand-ink">Ôn lại</h3>
          <Review key={deck.id} cls={cls} deck={deck} />
        </div>
      ) : cls ? (
        <p className="mt-4 text-[14px] text-body">Lớp chưa có kho từ nào.</p>
      ) : failed ? (
        <p role="alert" className="text-[14px] font-bold text-danger">
          Không tải được dữ liệu lớp, vui lòng thử lại.
        </p>
      ) : (
        <div className="h-40 rounded-xl bg-brand-soft animate-pulse" />
      )}
      <div className="mt-4 text-right">
        <button onClick={onClose} className={quiet}>
          Đóng
        </button>
      </div>
    </Modal>
  );
}
