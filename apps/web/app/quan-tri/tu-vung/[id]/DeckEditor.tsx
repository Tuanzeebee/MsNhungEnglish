'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LevelBadge } from '@/components/LevelFilter';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { card, outline, primary, quiet, useConfirm } from '../../ui';
import { badKeys, changesOf, countChanges, oneLine, rowsOf, type Row } from '../rows';
import { AiFilePick } from '../AiFilePick';
import { DeckInfo } from '../DeckInfo';
import { useUnsaved } from '../useUnsaved';
import { WordGrid } from '../WordGrid';

const NOTE =
  'Bấm vào ô để sửa. Sửa xong nhớ bấm Lưu thay đổi, chưa bấm Lưu thì chưa có gì thay đổi.';
const OFFLINE = 'Không kết nối được máy chủ, vui lòng thử lại.';

/** A saved word bank: look through it, edit, add and delete words, then save everything at once. */
export function DeckEditor({ id }: { id: number }) {
  const { ask, dialog } = useConfirm();
  const [deck, setDeck] = useState<Schemas['DeckDetail'] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [failed, setFailed] = useState(''); // could not open the bank
  const [error, setError] = useState(''); // could not save
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [savedNow, setSavedNow] = useState(false);
  const [naming, setNaming] = useState(false);

  const changes = useMemo(() => changesOf(deck?.words ?? [], rows), [deck, rows]);
  const dirty = countChanges(changes) > 0;
  const bad = useMemo(() => badKeys(rows).size, [rows]);

  const show = useCallback((d: Schemas['DeckDetail']) => {
    const words = d.words.map(oneLine);
    setDeck({ ...d, words });
    setRows(rowsOf(words));
    setError('');
  }, []);
  const discard = useCallback(() => deck && show(deck), [deck, show]);
  const guard = useUnsaved(dirty, ask, discard);

  /** Returns what went wrong, or nothing. */
  const load = useCallback(async () => {
    try {
      const { data, error, response } = await browserApi.GET('/v1/manage/vocab-sets/{id}', {
        params: { path: { id } },
      });
      if (data) return show(data);
      return response.status === 404 ? 'Không tìm thấy kho từ này.' : errorText(error);
    } catch {
      return OFFLINE;
    }
  }, [id, show]);

  const isDirty = useRef(dirty);
  useEffect(() => {
    isDirty.current = dirty;
  }, [dirty]);
  useEffect(() => {
    // Next keeps this page behind the next one and runs effects again on the way back (the browser's Back
    // and Forward ask nothing): what was typed must still be there.
    if (!isDirty.current) load().then((e) => setFailed(e ?? ''));
  }, [load]);

  async function save() {
    setBusy(true);
    setError('');
    try {
      const { data, error } = await browserApi.PUT('/v1/manage/vocab-sets/{id}/words', {
        params: { path: { id } },
        body: changes,
      });
      if (data) {
        show(data);
        setSavedNow(true);
      } else setError(errorText(error));
    } catch {
      setError(OFFLINE);
    }
    setBusy(false);
  }

  const back = (
    <Link href="/quan-tri/tu-vung" className="text-[14px] font-bold text-brand hover:underline">
      ← Kho từ vựng
    </Link>
  );

  if (!deck)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        {back}
        {failed ? (
          <div className={`${card} mt-5 p-6`}>
            <p role="alert" className="text-[15px] text-brand-ink">
              {failed}
            </p>
            <button
              type="button"
              onClick={() => {
                setFailed('');
                load().then((e) => setFailed(e ?? ''));
              }}
              className={`${quiet} mt-4`}
            >
              Tải lại
            </button>
          </div>
        ) : (
          <div className={`${card} mt-5 h-64 animate-pulse`} />
        )}
      </main>
    );

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      {back}
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-extrabold text-brand-ink wrap-anywhere">
            {deck.title} <LevelBadge level={deck.level} />
          </h1>
          <p className="mt-1 text-[14px] text-body">
            {deck.word_count} từ · {deck.class_count} lớp đang dùng ·{' '}
            {deck.public ? 'Công khai cho mọi người' : 'Chưa công khai'}
          </p>
        </div>
        <button type="button" onClick={() => setNaming(true)} className={outline}>
          <Icon name="pencil" className="h-4 w-4" />
          Tên, trình độ, công khai
        </button>
      </div>
      {naming && (
        <DeckInfo
          deck={deck}
          onClose={(saved) => {
            setNaming(false);
            // Only what the dialog edits: words typed in the grid stay unsaved, as they were.
            if (saved)
              setDeck(
                (d) => d && { ...d, title: saved.title, level: saved.level, public: saved.public },
              );
          }}
        />
      )}
      <section className={`${card} mt-5`}>
        <fieldset disabled={busy} className="min-w-0">
          <WordGrid
            rows={rows}
            setRows={setRows}
            note={NOTE}
            saved={deck.words}
            classCount={deck.class_count}
            reading={reading}
            setReading={setReading}
            tools={<AiFilePick guard={guard} deckId={id} />}
          />
        </fieldset>
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-gray-200 bg-white p-4 md:px-5">
          <div className="min-w-0 flex-1 basis-full text-[14px] text-brand-ink sm:basis-0">
            {error && (
              <p role="alert" className="font-bold text-danger">
                {error}
              </p>
            )}
            {dirty ? (
              <p>
                <b>Chưa lưu:</b> thêm {changes.add.length}, sửa {changes.update.length}, xóa{' '}
                {changes.delete.length}
                {bad > 0 && <span className="text-body"> · Còn {bad} dòng cần sửa.</span>}
              </p>
            ) : (
              <p role="status" className={savedNow ? 'font-bold' : 'text-body'}>
                {savedNow ? 'Đã lưu.' : 'Chưa có thay đổi nào.'}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={busy || !dirty}
            onClick={() =>
              ask({
                title: 'Bỏ các thay đổi?',
                body: `Thêm ${changes.add.length}, sửa ${changes.update.length}, xóa ${changes.delete.length} chưa lưu sẽ mất. Kho trở lại như lần lưu gần nhất.`,
                action: 'Bỏ thay đổi',
                run: () => {
                  setSavedNow(false);
                  return load(); // from the server: after "changed elsewhere" this is the way out
                },
              })
            }
            className={quiet}
          >
            Bỏ thay đổi
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || reading || !dirty || bad > 0}
            className={primary}
          >
            <Icon name="save" /> {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </div>
      </section>
      {dialog}
    </main>
  );
}
