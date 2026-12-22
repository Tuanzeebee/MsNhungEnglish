'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '@/components/Modal';
import type { ShowcaseItem } from '@/components/ShowcaseCards';
import { browserApi, errorText } from '@/lib/api';
import { shrinkImage, uploadImage } from '@/lib/upload-image';
import { field, primary } from '../lop/styles';
import { KINDS, type Kind, type TextField } from './kinds';

/** Add or edit one item. A chosen picture is only uploaded on save, so cancelling a wrong one leaves nothing behind. */
export function ShowcaseForm({
  kind,
  item,
  onClose,
}: {
  kind: Kind;
  item: ShowcaseItem | null;
  onClose: (saved: boolean) => void;
}) {
  const config = KINDS[kind];
  const [texts, setTexts] = useState<Partial<Record<TextField, string>>>(() =>
    Object.fromEntries(config.fields.map((f) => [f.key, item?.[f.key] ?? ''])),
  );
  const [saved, setSaved] = useState(item?.image_url ?? ''); // the picture already on the website
  const [picked, setPicked] = useState<{ blob: Blob; preview: string } | null>(null);
  const [reading, setReading] = useState(false); // a big photo takes a moment: saving waits for it
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const preview = picked?.preview;
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    setReading(true);
    try {
      const blob = await shrinkImage(file);
      setPicked({ blob, preview: URL.createObjectURL(blob) });
    } catch {
      setError('Không đọc được ảnh này. Cô chọn ảnh JPG, PNG hoặc WebP nhé.');
    }
    setReading(false);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = {
        ...texts,
        name: texts.name ?? '',
        image_url: picked ? await uploadImage(picked.blob) : saved,
      };
      const { error: err } = item
        ? await browserApi.PUT('/v1/manage/showcase/{id}', {
            params: { path: { id: item.id } },
            body,
          })
        : await browserApi.POST('/v1/manage/showcase', { body: { ...body, kind } });
      if (err) throw new Error(errorText(err));
      onClose(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được, vui lòng thử lại.');
      setBusy(false);
    }
  }

  const shown = preview ?? saved;
  return (
    <Modal title={item ? `Sửa ${config.one}` : `Thêm ${config.one}`} onClose={() => onClose(false)}>
      <form onSubmit={save} className="mt-4 space-y-4">
        {config.warning && (
          <p className="rounded-lg bg-tint-cream px-4 py-3 text-[13px] font-bold text-brand-ink">
            {config.warning}
          </p>
        )}
        <div>
          <p className="text-[14px] font-bold text-brand-ink">Ảnh</p>
          <div className="mt-1 flex flex-wrap items-center gap-4">
            {/* Same shape and crop as on the website, so the teacher sees what visitors will see. */}
            <div
              className={`grid w-[273px] max-w-full place-items-center overflow-hidden rounded-lg bg-brand-soft text-[13px] text-body ${kind === 'program' ? 'h-[140px]' : 'h-[180px]'}`}
            >
              {reading ? (
                'Đang đọc ảnh...'
              ) : shown ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, nothing to optimize
                <img
                  src={shown}
                  alt="Ảnh sẽ hiện trên web"
                  className={`h-full w-full object-cover ${kind === 'program' ? '' : 'object-[center_25%]'}`}
                />
              ) : (
                'Chưa có ảnh'
              )}
            </div>
            <div className="flex flex-col items-start gap-3 text-[14px] font-bold">
              <label className="inline-flex h-10 cursor-pointer items-center rounded-md border border-brand px-4 text-brand hover:bg-brand-soft has-focus-visible:outline-2">
                {shown ? 'Chọn ảnh khác' : 'Chọn ảnh'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    void pick(e.target.files?.[0]);
                    e.target.value = ''; // choosing the same file again must still fire
                  }}
                />
              </label>
              {picked ? (
                <button type="button" onClick={() => setPicked(null)} className="text-red-600">
                  {saved ? 'Huỷ, giữ ảnh cũ' : 'Huỷ ảnh này'}
                </button>
              ) : (
                saved && (
                  <button type="button" onClick={() => setSaved('')} className="text-red-600">
                    Bỏ ảnh
                  </button>
                )
              )}
            </div>
          </div>
          <p className="mt-2 text-[13px] text-body">Ảnh chỉ lên web khi cô bấm Lưu.</p>
        </div>
        {config.fields.map((f) => {
          const props = {
            value: texts[f.key] ?? '',
            onChange: (e: { target: { value: string } }) =>
              setTexts({ ...texts, [f.key]: e.target.value }),
            placeholder: f.placeholder,
            required: f.key === 'name',
            maxLength: f.key === 'name' ? 100 : 500,
          };
          return (
            <label key={f.key} className="block text-[14px] font-bold text-brand-ink">
              {f.label}
              {f.long ? (
                <textarea
                  {...props}
                  rows={2}
                  className="mt-1 w-full rounded-md border border-gray-300 p-3 text-[14px] font-normal focus:outline-none focus:border-brand"
                />
              ) : (
                <input {...props} className={`${field} mt-1 w-full font-normal`} />
              )}
            </label>
          );
        })}
        {error && (
          <p role="alert" className="text-[14px] font-bold text-red-600">
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button disabled={busy || reading} className={primary}>
            {busy ? 'Đang lưu...' : 'Lưu'}
          </button>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="h-10 px-4 text-[14px] font-bold text-body"
          >
            Huỷ
          </button>
        </div>
      </form>
    </Modal>
  );
}
