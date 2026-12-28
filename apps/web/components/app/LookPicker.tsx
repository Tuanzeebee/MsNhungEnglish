'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { BACKGROUNDS, shownBackground, THEMES, type Look } from '@/lib/look';
import { useSession } from './Session';

/** Pick a theme and a background. Every tap shows at once behind the dialog and is saved to the account. */
export function LookPicker({ onClose }: { onClose: () => void }) {
  const { look, setLook } = useSession();
  const [error, setError] = useState('');

  async function choose(next: Look) {
    setError('');
    if (!(await setLook(next))) setError('Chưa lưu được lựa chọn. Bạn thử lại nhé.');
  }

  return (
    <Modal title="Giao diện và hình nền" onClose={onClose}>
      <fieldset className="mt-4">
        <legend className="text-[14px] font-bold text-body">Giao diện</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
          {THEMES.map((t) => {
            const active = t.id === look.theme;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => choose({ ...look, theme: t.id })}
                className={`relative rounded-xl border-2 p-2 text-center ${active ? 'border-brand bg-brand-soft' : 'border-gray-200 hover:border-brand/50'}`}
              >
                <span className="look-thumb" data-bg={t.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/art/${t.mascot}-0.webp`} alt="" />
                </span>
                <b className="mt-2 block text-[15px] text-brand-ink">{t.name}</b>
                <span className="block text-[12px] leading-tight text-body">{t.tagline}</span>
                {active && <Tick />}
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="text-[14px] font-bold text-body">Hình nền</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
          {BACKGROUNDS.map((b) => {
            const active = b.id === look.background;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={active}
                onClick={() => choose({ ...look, background: b.id })}
                className={`relative rounded-xl border-2 p-1.5 text-center ${active ? 'border-brand bg-brand-soft' : 'border-gray-200 hover:border-brand/50'}`}
              >
                <span
                  className="look-thumb look-thumb-small"
                  data-bg={shownBackground({ ...look, background: b.id })}
                />
                <span className="mt-1.5 block text-[12px] leading-tight font-bold text-brand-ink">
                  {b.name}
                </span>
                {active && <Tick />}
              </button>
            );
          })}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 text-[14px] font-bold text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={onClose}
        className="mt-6 h-12 w-full rounded-md bg-brand text-[15px] font-bold text-white hover:bg-brand-dark"
      >
        Xong
      </button>
    </Modal>
  );
}

const Tick = () => (
  <span className="absolute -top-2 -right-2 grid h-6 w-6 place-items-center rounded-full bg-brand text-white">
    <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3} />
  </span>
);
