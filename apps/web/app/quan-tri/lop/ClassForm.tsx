'use client';

import { useState } from 'react';
import { Modal } from '@/components/Modal';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { flattenGroups, formGroups, PERIODS, type Slot } from '@/lib/schedule';
import { changeDecks, DeckPicker } from './DeckPicker';
import { SlotEditor } from './SlotEditor';
import { field, primary, quiet, useConfirm } from '../ui';

type ClassSummary = Schemas['ClassSummary'];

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
  const [name, setName] = useState(cls?.name ?? '');
  const had = cls?.vocab_sets.map((d) => d.id) ?? [];
  const [picked, setPicked] = useState(had);
  const [batch, setBatch] = useState(cls?.batch_size ?? 20);
  const [groups, setGroups] = useState(() => formGroups(slots));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { ask, dialog } = useConfirm();
  // Banks taken out that the class has studied: their marks go with them.
  const lost = cls?.vocab_sets.filter((d) => d.progress > 0 && !picked.includes(d.id)) ?? [];

  function submit() {
    if (!lost.length) return save();
    ask({
      title: 'Gỡ kho lớp đang học?',
      body: (
        <>
          Lớp sẽ mất mốc của <b className="text-brand-ink">{lost.map((d) => d.title).join(', ')}</b>
          . Sau này gắn lại thì tính từ đầu. Lịch sử các buổi vẫn còn.
        </>
      ),
      action: 'Gỡ và lưu',
      run: () => {
        save(); // its error shows in the form
      },
    });
  }

  async function save() {
    if (groups.slice(PERIODS.length).some((g) => g.days.length === 0))
      return setError('Chọn ít nhất một thứ cho mỗi giờ khác, hoặc xóa giờ đó.');
    setSaving(true);
    const body = { name, batch_size: batch, slots: flattenGroups(groups) };
    const add = picked.filter((id) => !had.includes(id));
    const remove = had.filter((id) => !picked.includes(id));
    try {
      const { error } = cls
        ? await browserApi.PUT('/v1/manage/classes/{id}', {
            params: { path: { id: cls.id } },
            body,
          })
        : await browserApi.POST('/v1/manage/classes', { body: { ...body, vocab_set_ids: picked } });
      const failed = error
        ? errorText(error)
        : cls && (add.length || remove.length)
          ? await changeDecks(cls.id, { add, remove })
          : undefined;
      if (failed) setError(failed);
      else onClose(true);
    } catch {
      setError('Không lưu được, vui lòng kiểm tra mạng rồi thử lại.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={cls ? 'Sửa lớp' : 'Tạo lớp mới'} onClose={() => onClose(false)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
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
        <label className="text-[15px] font-bold text-brand-ink">
          Số từ mỗi buổi
          <input
            type="number"
            min={1}
            max={200}
            value={batch}
            onChange={(e) => setBatch(Number(e.target.value))}
            className={`${field} mt-1 block w-28 font-normal`}
          />
        </label>
        <fieldset className="min-w-0">
          <legend className="text-[15px] font-bold text-brand-ink">
            Kho từ của lớp{picked.length > 0 && ` (${picked.length})`}
          </legend>
          <p className="mt-1 mb-3 text-[14px] text-body">
            Học sinh thấy mọi kho được chọn. Chưa cần thì để trống, lúc dạy tới chủ đề nào cô thêm
            kho đó ở trang lớp.
          </p>
          <DeckPicker value={picked} onChange={setPicked} />
        </fieldset>
        {error && (
          <p role="alert" className="text-[14px] font-bold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => onClose(false)} className={quiet}>
            Hủy
          </button>
          <button disabled={saving || !name.trim()} className={primary}>
            {cls ? 'Lưu' : 'Tạo lớp'}
          </button>
        </div>
      </form>
      {dialog}
    </Modal>
  );
}
