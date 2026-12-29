'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/** Plays one slice [startMs, endMs) of a long audio file (TOEIC practice replay). No file cutting. */
export function ClipPlayer({
  src,
  startMs,
  endMs,
}: {
  src: string;
  startMs: number;
  endMs: number;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const stopAtEnd = () => {
      if (a.currentTime * 1000 >= endMs) a.pause();
    };
    const onPause = () => setPlaying(false);
    a.addEventListener('timeupdate', stopAtEnd);
    a.addEventListener('pause', onPause);
    return () => {
      a.removeEventListener('timeupdate', stopAtEnd);
      a.removeEventListener('pause', onPause);
    };
  }, [endMs]);

  async function toggle() {
    const a = audio.current;
    if (!a) return;
    if (playing) return a.pause();
    a.currentTime = startMs / 1000;
    setPlaying(true);
    await a.play().catch(() => setPlaying(false));
  }

  return (
    <>
      <audio ref={audio} src={src} preload="none" />
      <button
        type="button"
        onClick={toggle}
        className="inline-flex items-center gap-2 h-11 px-4 rounded-md bg-brand-sky text-brand font-bold text-[15px] hover:bg-brand-soft"
      >
        <Icon name="speaker" className="w-4 h-4" strokeWidth={2} />
        {playing ? 'Dừng' : 'Nghe lại'}
      </button>
    </>
  );
}
