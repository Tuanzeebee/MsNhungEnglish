'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ProgramCard,
  StudentCard,
  TeacherCard,
  type ShowcaseItem,
} from '@/components/ShowcaseCards';
import { browserApi, errorText } from '@/lib/api';
import { primary } from '../lop/styles';
import { KINDS, type Kind } from './kinds';
import { ShowcaseForm } from './ShowcaseForm';

const CARD = { program: ProgramCard, teacher: TeacherCard, student: StudentCard };

/** One admin page of home page content: the cards as visitors see them, to add, edit, reorder and delete. */
export function ShowcaseAdmin({ kind }: { kind: Kind }) {
  const config = KINDS[kind];
  const Card = CARD[kind];
  const [items, setItems] = useState<ShowcaseItem[] | null>(null);
  const [editing, setEditing] = useState<ShowcaseItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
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

  async function remove(id: number) {
    if (deleting !== id) return setDeleting(id);
    setDeleting(null);
    setError('');
    const { error: err } = await browserApi.DELETE('/v1/manage/showcase/{id}', {
      params: { path: { id } },
    });
    if (err) setError(errorText(err));
    load();
  }

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">{config.title}</h1>
        <button onClick={() => setEditing('new')} className={primary}>
          + Thêm {config.one}
        </button>
      </div>
      <p className="mt-2 text-[14px] text-body">{config.intro}</p>
      {config.warning && (
        <p className="mt-3 rounded-lg bg-tint-cream px-4 py-3 text-[14px] text-brand-ink">
          <b>Lưu ý:</b> {config.warning}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-[14px] font-bold text-red-600">
          {error}
        </p>
      )}

      {items === null ? (
        !error && <div className="mt-6 h-64 rounded-2xl bg-white/70 animate-pulse" />
      ) : items.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-white p-6 text-[14px] text-body">{config.empty}</p>
      ) : (
        <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, i) => (
            <li key={item.id} className="flex flex-col rounded-2xl bg-white p-4">
              <div className="flex-1">
                <Card item={item} index={i} />
              </div>
              <div className="mt-4 flex items-center gap-4 border-t border-gray-100 pt-3 text-[14px] font-bold">
                <button onClick={() => setEditing(item)} className="text-brand">
                  Sửa
                </button>
                <button
                  onClick={() => remove(item.id)}
                  onBlur={() => setDeleting(null)}
                  className="text-red-600"
                >
                  {deleting === item.id ? 'Bấm lần nữa để xoá' : 'Xoá'}
                </button>
                <span className="ml-auto flex gap-2 text-brand-ink">
                  <button
                    onClick={() => move(i, -1)}
                    disabled={busy || i === 0}
                    aria-label={`Đưa ${item.name} lên trước`}
                    className="h-8 w-8 rounded-md border border-gray-300 disabled:opacity-30"
                  >
                    ←
                  </button>
                  <button
                    onClick={() => move(i, 1)}
                    disabled={busy || i === items.length - 1}
                    aria-label={`Đưa ${item.name} ra sau`}
                    className="h-8 w-8 rounded-md border border-gray-300 disabled:opacity-30"
                  >
                    →
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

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
