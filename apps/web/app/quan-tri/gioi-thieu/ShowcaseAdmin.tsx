'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ProgramCard,
  StudentCard,
  TeacherCard,
  type ShowcaseItem,
} from '@/components/ShowcaseCards';
import { browserApi, errorText } from '@/lib/api';
import { Icon } from '@/components/Icon';
import { card, danger, primary, rowBtn, useConfirm } from '../ui';
import { KINDS, type Kind } from './kinds';
import { ShowcaseForm } from './ShowcaseForm';

const CARD = { program: ProgramCard, teacher: TeacherCard, student: StudentCard };

/** One admin page of home page content: the cards as visitors see them, to add, edit, reorder and delete. */
export function ShowcaseAdmin({ kind }: { kind: Kind }) {
  const config = KINDS[kind];
  const Card = CARD[kind];
  const [items, setItems] = useState<ShowcaseItem[] | null>(null);
  const [editing, setEditing] = useState<ShowcaseItem | 'new' | null>(null);
  const { ask, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/showcase', { params: { query: { kind } } })
        .then(({ data, error: err }) => {
          if (data) setItems(data);
          else setError(errorText(err));
        })
        .catch(() => setError('Không tải được dữ liệu, vui lòng tải lại trang.')),
    [kind],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function move(index: number, by: 1 | -1) {
    if (!items) return;
    const next = [...items];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setItems(next);
    setBusy(true); // one reorder at a time, so an older answer cannot land last
    setError('');
    const { error: err } = await browserApi.PUT('/v1/manage/showcase/order', {
      body: { kind, ids: next.map((i) => i.id) },
    });
    setBusy(false);
    if (err) {
      setError(errorText(err));
      load();
    }
  }

  const remove = (item: ShowcaseItem) =>
    ask({
      title: `Xóa ${config.one}?`,
      body: (
        <>
          <b className="text-brand-ink">“{item.name}”</b> và ảnh sẽ mất khỏi trang web, không lấy
          lại được.
        </>
      ),
      action: 'Xóa',
      run: async () => {
        const { error: err } = await browserApi.DELETE('/v1/manage/showcase/{id}', {
          params: { path: { id: item.id } },
        });
        if (err) return errorText(err);
        load();
      },
    });

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">{config.title}</h1>
        <button onClick={() => setEditing('new')} className={primary}>
          <Icon name="plus" /> Thêm {config.one}
        </button>
      </div>
      <p className="mt-2 text-[14px] text-body">{config.intro}</p>
      {config.warning && (
        <p className="mt-3 rounded-lg bg-tint-cream px-4 py-3 text-[14px] text-brand-ink">
          <b>Lưu ý:</b> {config.warning}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-[14px] font-bold text-danger">
          {error}
        </p>
      )}

      {items === null ? (
        !error && <div className="mt-6 h-64 rounded-2xl bg-white/70 animate-pulse" />
      ) : items.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-gray-200 bg-white p-6 text-[14px] text-body">
          {config.empty}
        </p>
      ) : (
        <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, i) => (
            <li key={item.id} className={`${card} flex flex-col p-4`}>
              <div className="flex-1">
                <Card item={item} index={i} />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                <button onClick={() => setEditing(item)} className={rowBtn}>
                  <Icon name="pencil" className="h-4 w-4" /> Sửa
                </button>
                <span className="flex gap-1 text-brand-ink">
                  <button
                    onClick={() => move(i, -1)}
                    disabled={busy || i === 0}
                    aria-label={`Đưa ${item.name} lên trước`}
                    className="h-11 w-11 rounded-lg border border-gray-300 disabled:opacity-30"
                  >
                    ←
                  </button>
                  <button
                    onClick={() => move(i, 1)}
                    disabled={busy || i === items.length - 1}
                    aria-label={`Đưa ${item.name} ra sau`}
                    className="h-11 w-11 rounded-lg border border-gray-300 disabled:opacity-30"
                  >
                    →
                  </button>
                </span>
                <button
                  onClick={() => remove(item)}
                  aria-label={`Xóa ${item.name}`}
                  className={`${danger} ml-auto`}
                >
                  <Icon name="trash" className="h-4 w-4" /> Xóa
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {dialog}
      {editing && (
        <ShowcaseForm
          kind={kind}
          item={editing === 'new' ? null : editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) load();
          }}
        />
      )}
    </main>
  );
}
