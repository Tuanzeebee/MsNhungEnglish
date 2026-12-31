'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, errorText } from '@/lib/api';
import type { Level } from '@/lib/levels';
import { card, field, primary, quiet, useConfirm } from '../../ui';
import { badKeys, blankRows, changesOf, isBlank } from '../rows';
import { AiFilePick } from '../AiFilePick';
import { LevelSelect } from '../DeckInfo';
import { useUnsaved } from '../useUnsaved';
import { WordGrid } from '../WordGrid';

const NOTE = 'Bấm vào ô để gõ. Mỗi dòng cần có Từ và Nghĩa. Nhập xong nhớ bấm Lưu kho.';

export function NewDeck() {
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState<Level>('');
  const [rows, setRows] = useState(() => blankRows(10));
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');

  const words = rows.filter((r) => !isBlank(r)).length;
  const bad = badKeys(rows).size;
  // Next keeps this page alive behind the next one: leave an empty form to come back to.
  const reset = useCallback(() => {
    setTitle('');
    setLevel('');
    setRows(blankRows(10));
    setError('');
  }, []);
  const guard = useUnsaved(words > 0 || title.trim() !== '', ask, reset);

  async function save() {
    setBusy(true);
    setError('');
    try {
      const { data, error } = await browserApi.POST('/v1/manage/vocab-sets', {
        body: { title, level, words: changesOf([], rows).add },
      });
      if (data) {
        reset();
        router.push(`/quan-tri/tu-vung/${data.id}`);
      } else setError(errorText(error));
    } catch {
      setError('Không kết nối được máy chủ, vui lòng thử lại.');
    }
    setBusy(false);
  }

  const missing =
    words === 0
      ? 'Chưa có từ nào.'
      : bad > 0
        ? `Còn ${bad} dòng cần sửa.`
        : title.trim() === ''
          ? 'Cô đặt tên kho để lưu.'
          : '';

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri/tu-vung" className="text-[14px] font-bold text-brand hover:underline">
        ← Kho từ vựng
      </Link>
      <h1 className="mt-1 text-[26px] font-extrabold text-brand-ink">Tạo kho mới</h1>
      <section className={`${card} mt-5`}>
        <fieldset disabled={busy} className="min-w-0">
          <div className="grid gap-4 px-4 pt-4 sm:grid-cols-[1fr_160px] md:px-5 md:pt-5">
            <label className="block text-[14px] font-bold text-brand-ink">
              Tên kho
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Ví dụ: Travel"
                className={`${field} mt-1 w-full font-normal`}
              />
            </label>
            <LevelSelect value={level} onChange={setLevel} />
          </div>
          <WordGrid
            rows={rows}
            setRows={setRows}
            note={NOTE}
            reading={reading}
            setReading={setReading}
            tools={<AiFilePick guard={guard} />}
          />
        </fieldset>
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-gray-200 bg-white p-4 md:px-5">
          <div className="min-w-0 flex-1 basis-full text-[14px] sm:basis-0">
            {error ? (
              <p role="alert" className="font-bold text-danger">
                {error}
              </p>
            ) : (
              <p className="text-brand-ink">
                <b>{words} từ</b>
                {missing && <span className="text-body"> · {missing}</span>}
              </p>
            )}
          </div>
          <Link href="/quan-tri/tu-vung" className={quiet}>
            Hủy
          </Link>
          <button
            type="button"
            onClick={save}
            disabled={busy || reading || missing !== ''}
            className={primary}
          >
            <Icon name="save" /> {busy ? 'Đang lưu…' : `Lưu kho (${words} từ)`}
          </button>
        </div>
      </section>
      {dialog}
    </main>
  );
}
