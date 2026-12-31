'use client';

import { useState } from 'react';
import { Modal } from '@/components/Modal';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { LEVELS, type Level } from '@/lib/levels';
import { field, primary, quiet } from '../ui';

type Deck = Schemas['DeckSummary'];

export function LevelSelect({ value, onChange }: { value: Level; onChange: (l: Level) => void }) {
  return (
    <label className="block text-[14px] font-bold text-brand-ink">
      Trình độ
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Level)}
        className={`${field} mt-1 w-full font-normal`}
      >
        <option value="">Chưa đặt</option>
        {LEVELS.map((l) => (
          <option key={l}>{l}</option>
        ))}
      </select>
    </label>
  );
}

/** The dialog for a bank's name, level, and whether everybody can study it. */
export function DeckInfo({ deck, onClose }: { deck: Deck; onClose: (saved?: Deck) => void }) {
  const [title, setTitle] = useState(deck.title);
  const [level, setLevel] = useState(deck.level);
  const [open, setOpen] = useState(deck.public);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      const { data, error } = await browserApi.PUT('/v1/manage/vocab-sets/{id}', {
        params: { path: { id: deck.id } },
        body: { title, level, public: open },
      });
      if (data) return onClose(data);
      setError(errorText(error));
    } catch {
      setError('Không kết nối được máy chủ, vui lòng thử lại.');
    }
    setBusy(false);
  }

  return (
    <Modal title="Thông tin kho từ" onClose={() => onClose()} locked={busy} narrow>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="mt-4 grid gap-4"
      >
        <label className="block text-[14px] font-bold text-brand-ink">
          Tên kho
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className={`${field} mt-1 w-full font-normal`}
          />
        </label>
        <LevelSelect value={level} onChange={setLevel} />
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3">
          <input
            type="checkbox"
            checked={open}
            onChange={(e) => setOpen(e.target.checked)}
            className="mt-0.5 h-6 w-6 shrink-0 accent-brand"
          />
          <span className="text-[14px] text-body">
            <b className="block text-brand-ink">Công khai cho mọi người học</b>
            Kho hiện ở trang Từ vựng, ai vào web cũng học được, kể cả người chưa đăng nhập. Các lớp
            đang dùng kho không bị ảnh hưởng.
          </span>
        </label>
        {error && (
          <p role="alert" className="text-[14px] font-bold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => onClose()} className={quiet}>
            Hủy
          </button>
          <button disabled={busy || !title.trim()} className={primary}>
            {busy ? 'Đang lưu…' : 'Lưu'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
