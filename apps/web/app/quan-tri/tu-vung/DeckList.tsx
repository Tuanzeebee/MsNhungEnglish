'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LevelBadge, LevelFilter } from '@/components/LevelFilter';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import type { Level } from '@/lib/levels';
import { card, danger, primary, rowBtn, useConfirm } from '../ui';
import { DeckInfo } from './DeckInfo';
import { importStatus, isReading } from './table-file';

type Deck = Schemas['DeckSummary'];

/** The teacher's word banks: open one, make a new one, delete an unused one. */
export function DeckList() {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [files, setFiles] = useState<Schemas['VocabImport'][]>([]);
  const [error, setError] = useState('');
  const [level, setLevel] = useState<Level>('');
  const [naming, setNaming] = useState<Deck | null>(null);
  const { ask, dialog } = useConfirm();

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/vocab-sets')
        .then(({ data }) => setDecks(data ?? []))
        .catch(() => setError('Không tải được danh sách kho từ, vui lòng tải lại trang.')),
    [],
  );
  const loadFiles = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/vocab-imports')
        .then(({ data }) => data && setFiles(data.imports))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    load();
    loadFiles();
  }, [load, loadFiles]);
  const reading = files.some(isReading);
  useEffect(() => {
    if (!reading) return;
    const t = setInterval(loadFiles, 3000);
    return () => clearInterval(t);
  }, [reading, loadFiles]);

  const remove = (d: Deck) =>
    ask({
      title: 'Xóa kho từ này?',
      body: (
        <>
          <b className="text-brand-ink">“{d.title}”</b> và {d.word_count} từ trong kho sẽ mất, không
          lấy lại được.
        </>
      ),
      action: 'Xóa kho từ',
      run: async () => {
        const { error } = await browserApi.DELETE('/v1/manage/vocab-sets/{id}', {
          params: { path: { id: d.id } },
        });
        if (error) return errorText(error);
        load();
      },
    });

  const drop = (f: Schemas['VocabImport']) =>
    ask({
      title: isReading(f) ? 'Hủy đọc file này?' : 'Bỏ kết quả đọc file này?',
      body: (
        <>
          <b className="text-brand-ink">“{f.file_name}”</b> chưa được lưu vào kho nào. Muốn đọc lại
          thì cô phải tải file lên lần nữa.
        </>
      ),
      action: isReading(f) ? 'Hủy đọc' : 'Bỏ kết quả',
      run: async () => {
        const { error, response } = await browserApi.DELETE('/v1/manage/vocab-imports/{id}', {
          params: { path: { id: f.id } },
        });
        if (error && response.status !== 404) return errorText(error);
        loadFiles();
      },
    });

  const shown = (decks ?? []).filter((d) => !level || d.level === level);

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Kho từ vựng</h1>
        <Link href="/quan-tri/tu-vung/moi" className={primary}>
          <Icon name="plus" />
          Tạo kho mới
        </Link>
      </div>
      <p className="mt-2 text-[14px] text-body">
        Mỗi chủ đề một kho. Gắn kho vào lớp ở trang{' '}
        <Link href="/quan-tri/lop" className="font-bold text-brand underline">
          Lớp học
        </Link>{' '}
        thì học sinh lớp đó học được. Bật Công khai thì mọi người học được ở trang{' '}
        <Link href="/tu-vung" className="font-bold text-brand underline">
          Từ vựng
        </Link>
        .
      </p>
      <p className="mt-3 rounded-lg bg-tint-cream px-4 py-3 text-[14px] text-brand-ink">
        <b>Lưu ý:</b> kho đang có lớp dùng thì không xóa được. Muốn xóa, cô hoặc trợ giảng vào{' '}
        <Link href="/quan-tri/lop" className="font-bold text-brand underline">
          Lớp học
        </Link>{' '}
        gỡ kho khỏi các lớp đó trước.
      </p>
      {error && <p className="mt-4 text-[14px] font-bold text-danger">{error}</p>}

      {files.length > 0 && (
        <section className={`${card} mt-6`} aria-labelledby="ai-files">
          <h2 id="ai-files" className="px-4 pt-4 text-[16px] font-extrabold text-brand-ink">
            File AI đang đọc hoặc chờ cô xem
          </h2>
          <ul className="divide-y divide-gray-100">
            {files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1 basis-[220px]">
                  <b className="text-brand-ink wrap-anywhere">{f.file_name}</b>
                  <p
                    className={`text-[13px] ${f.status === 'failed' ? 'text-danger' : 'text-body'}`}
                  >
                    {importStatus(f)}
                  </p>
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <Link href={`/quan-tri/tu-vung/doc-file/${f.id}`} className={rowBtn}>
                    <Icon name="eye" className="h-4 w-4" />
                    Xem
                  </Link>
                  <button
                    type="button"
                    onClick={() => drop(f)}
                    aria-label={`Xóa file ${f.file_name}`}
                    className={`${danger} ml-auto sm:ml-6`}
                  >
                    <Icon name="trash" className="h-4 w-4" /> Xóa
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {decks && (
        <div className="mt-6">
          <LevelFilter items={decks} value={level} onChange={setLevel} />
        </div>
      )}
      <div className={`${card} mt-4 divide-y divide-gray-100`}>
        {decks === null ? (
          <div className="h-32 animate-pulse" />
        ) : shown.length === 0 ? (
          <p className="p-6 text-[14px] text-body">
            {decks.length
              ? `Chưa có kho nào ở trình độ ${level}.`
              : 'Chưa có kho từ nào. Bấm “Tạo kho mới”.'}
          </p>
        ) : (
          shown.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <b className="text-brand-ink wrap-anywhere">{d.title}</b>{' '}
                <LevelBadge level={d.level} />{' '}
                {d.public && (
                  <span className="inline-block rounded-full bg-tint-mint px-2.5 py-0.5 align-middle text-[13px] font-bold text-brand-ink">
                    Công khai
                  </span>
                )}
                <p className="text-[13px] text-body">
                  {d.word_count} từ · {d.class_count} lớp đang dùng
                </p>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Link href={`/quan-tri/tu-vung/${d.id}`} className={rowBtn}>
                  <Icon name="pencil" className="h-4 w-4" />
                  Xem / sửa từ
                </Link>
                <button
                  onClick={() => setNaming(d)}
                  aria-label={`Tên, trình độ, công khai: ${d.title}`}
                  className={rowBtn}
                >
                  Trình độ, công khai
                </button>
                <button
                  onClick={() => remove(d)}
                  disabled={d.class_count > 0}
                  title={d.class_count > 0 ? 'Kho đang được lớp dùng' : undefined}
                  aria-label={`Xóa kho ${d.title}`}
                  className={`${danger} ml-auto sm:ml-6`}
                >
                  <Icon name="trash" className="h-4 w-4" /> Xóa
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      {naming && (
        <DeckInfo
          deck={naming}
          onClose={(saved) => {
            setNaming(null);
            if (saved) load();
          }}
        />
      )}
      {dialog}
    </main>
  );
}
