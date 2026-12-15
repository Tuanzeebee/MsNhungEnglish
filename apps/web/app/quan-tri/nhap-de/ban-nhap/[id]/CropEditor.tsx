'use client';

import Image from 'next/image';
import { useRef, useState, type PointerEvent } from 'react';
import type { Box } from './review';

const num = 'h-8 w-[76px] rounded-md border border-gray-300 px-2 text-[13px] text-brand-ink';

/**
 * Draw a box on a page scan (drag with the mouse or type x, y, w, h in page pixels) and cut it again.
 * With several pages (a photo the worker missed) the teacher picks the page first.
 */
export function CropEditor({
  pages,
  pageKey: initialPage,
  box: initialBox,
  busy,
  onCrop,
  onCancel,
}: {
  pages: { key: string; url: string }[];
  pageKey: string;
  box: Box | null;
  busy: boolean;
  onCrop: (pageKey: string, box: Box) => void;
  onCancel: () => void;
}) {
  const [pageKey, setPageKey] = useState(initialPage);
  const [box, setBox] = useState<Box>(initialBox ?? [0, 0, 0, 0]);
  const [scale, setScale] = useState(0); // displayed px per page px
  const drag = useRef<{ x: number; y: number } | null>(null);
  const page = pages.find((p) => p.key === pageKey) ?? pages[0];

  function at(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.round((e.clientX - r.left) / scale),
      y: Math.round((e.clientY - r.top) / scale),
    };
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!scale) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = at(e);
    setBox([drag.current.x, drag.current.y, 0, 0]);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const s = drag.current;
    if (!s) return;
    const p = at(e);
    setBox([Math.min(s.x, p.x), Math.min(s.y, p.y), Math.abs(p.x - s.x), Math.abs(p.y - s.y)]);
  }

  const setPart = (i: number, v: string) =>
    setBox((b) => b.map((x, k) => (k === i ? Math.max(0, Math.round(Number(v) || 0)) : x)) as Box);

  return (
    <div className="rounded-xl border border-brand-sky bg-brand-soft p-3 space-y-3">
      {pages.length > 1 && (
        <label className="block text-[13px] text-body">
          Trang gốc
          <select
            className="ml-2 h-8 rounded-md border border-gray-300 px-2 text-[13px] text-brand-ink"
            value={pageKey}
            onChange={(e) => {
              setPageKey(e.target.value);
              setScale(0);
            }}
          >
            {pages.map((p, i) => (
              <option key={p.key} value={p.key}>
                Trang {i + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="text-[13px] text-body">Kéo chuột trên ảnh trang để vẽ khung mới.</p>
      <div
        className="relative max-w-[720px] touch-none select-none cursor-crosshair"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
      >
        <Image
          src={page.url}
          alt="Ảnh trang gốc"
          width={1654}
          height={2339}
          sizes="720px"
          unoptimized
          draggable={false}
          className="w-full h-auto rounded border border-gray-200"
          onLoad={(e) => {
            const img = e.currentTarget;
            setScale(img.clientWidth / img.naturalWidth);
          }}
        />
        {scale > 0 && box[2] > 0 && (
          <div
            className="absolute border-2 border-brand-accent bg-brand-accent/10 pointer-events-none"
            style={{
              left: box[0] * scale,
              top: box[1] * scale,
              width: box[2] * scale,
              height: box[3] * scale,
            }}
          />
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {(['x', 'y', 'rộng', 'cao'] as const).map((label, i) => (
          <label key={label} className="text-[12px] text-body">
            {label}
            <input
              type="number"
              min={0}
              className={`${num} block`}
              value={box[i]}
              onChange={(e) => setPart(i, e.target.value)}
            />
          </label>
        ))}
        <button
          type="button"
          disabled={busy || box[2] < 4 || box[3] < 4}
          onClick={() => onCrop(page.key, box)}
          className="h-8 px-3 rounded-md bg-brand text-white text-[13px] font-bold disabled:opacity-50"
        >
          {busy ? 'Đang cắt…' : 'Cắt ảnh'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-8 px-3 rounded-md border border-gray-300 text-[13px] font-bold text-brand-ink"
        >
          Huỷ
        </button>
      </div>
    </div>
  );
}
