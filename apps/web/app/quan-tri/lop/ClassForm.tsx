'use client';

import { useEffect, useRef, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { flattenGroups, formGroups, PERIODS, type Slot } from '@/lib/schedule';
import { SlotEditor } from './SlotEditor';
import { field, primary } from './styles';

type ClassSummary = Schemas['ClassSummary'];
type Deck = Schemas['DeckSummary'];

/** The dialog that creates a class (with `slots` already ticked) or edits `cls`. */
export function ClassForm({
  cls,
  slots = cls?.slots ?? [],
  onClose,
}: {
  cls?: ClassSummary;
  slots?: Slot[];
  onClose: (saved: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(cls?.name ?? '');
  const [picked, setPicked] = useState(cls?.vocab_set_id ?? 0);
  const [batch, setBatch] = useState(cls?.batch_size ?? 20);
  const [groups, setGroups] = useState(() => formGroups(slots));
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    browserApi
      .GET('/v1/manage/vocab-sets')
      .then(({ data }) => setDecks(data ?? []))
      .catch(() => setError('Không tải được danh sách kho từ, vui lòng tải lại trang.'));
  }, []);

  const own = decks?.filter((d) => !d.public || d.id === cls?.vocab_set_id) ?? [];
  const deckId = picked || (own.length === 1 ? own[0].id : 0);

  async function save() {
    if (groups.slice(PERIODS.length).some((g) => g.days.length === 0))
      return setError('Chọn ít nhất một thứ cho mỗi giờ khác, hoặc xoá giờ đó.');
    setSaving(true);
    const body = { name, vocab_set_id: deckId, batch_size: batch, slots: flattenGroups(groups) };
    try {
      const { error } = cls
        ? await browserApi.PUT('/v1/manage/classes/{id}', {
            params: { path: { id: cls.id } },
            // The mark stays as it is; "Sửa mốc" edits it.
            body: { ...body, progress: cls.progress },
          })
        : await browserApi.POST('/v1/manage/classes', { body });
      if (error) setError(errorText(error));
      else onClose(true);
    } catch {
      setError('Không lưu được, vui lòng kiểm tra mạng rồi thử lại.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={() => onClose(false)}
      aria-labelledby="class-form-title"
      className="m-auto w-[calc(100%-1.5rem)] max-w-[640px] rounded-2xl bg-white p-5 md:p-6 backdrop:bg-brand-ink/50"
    >
      <h2 id="class-form-title" className="text-[20px] font-extrabold text-brand-ink">
        {cls ? 'Sửa lớp' : 'Tạo lớp mới'}
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="mt-4 grid gap-5"
      >
        <label className="text-[15px] font-bold text-brand-ink">
          Tên lớp
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder="Ví dụ: Giao tiếp 1"
            className={`${field} mt-1 w-full font-normal`}
          />
        </label>
        <SlotEditor value={groups} onChange={setGroups} />
        <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
          <label className="text-[15px] font-bold text-brand-ink">
            Kho từ vựng
            <select
              value={deckId}
              onChange={(e) => setPicked(Number(e.target.value))}
              className={`${field} mt-1 w-full font-normal`}
            >
              <option value={0}>Chọn kho từ…</option>
              {own.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.word_count} từ)
                </option>
              ))}
            </select>
          </label>
          <label className="text-[15px] font-bold text-brand-ink">
            Số từ mỗi buổi
            <input
              type="number"
              min={1}
              max={200}
              value={batch}
              onChange={(e) => setBatch(Number(e.target.value))}
              className={`${field} mt-1 w-full font-normal`}
            />
          </label>
        </div>
        {decks && own.length === 0 && (
          <p className="text-[14px] text-body">
            Chưa có kho từ. Vào “Kho từ vựng” để nhập kho trước.
          </p>
        )}
        {error && (
          <p role="alert" className="text-[14px] font-bold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onClose(false)}
            className="h-11 px-4 text-[15px] font-bold text-body"
          >
            Huỷ
          </button>
          <button disabled={saving || !name.trim() || !deckId} className={primary}>
            {cls ? 'Lưu' : 'Tạo lớp'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
