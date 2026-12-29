'use client';

import Image from 'next/image';
import { useState } from 'react';

type Section = { passage?: string | null; image_urls: string[]; part?: number | null };

/**
 * A section's reading text and pictures. Pictures alone (TOEIC Part 1 photos, Part 3/4 graphics)
 * are shown as is. With a passage too (Part 6/7), the text read from the scan is shown and the
 * original is one click away ("Xem bản gốc"), in case the reading got something wrong.
 */
export function SectionMedia({ section }: { section: Section }) {
  const [original, setOriginal] = useState(false);
  const { passage, image_urls: images } = section;
  if (!passage && images.length === 0) return null;

  const pictures = (
    <div className="space-y-3">
      {images.map((src, i) => (
        <Image
          key={src}
          src={src}
          alt={section.part ? `Hình ${i + 1} của Part ${section.part}` : `Hình ${i + 1}`}
          width={1200}
          height={900}
          sizes="(min-width: 1024px) 800px, 100vw"
          className="w-full h-auto rounded-lg border border-gray-200"
        />
      ))}
    </div>
  );
  if (!passage) return pictures;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="text-[14px] font-bold text-brand uppercase">Đọc đoạn văn sau</p>
        {images.length > 0 && (
          <button
            type="button"
            onClick={() => setOriginal((o) => !o)}
            aria-pressed={original}
            className="text-[14px] font-bold text-brand underline underline-offset-2"
          >
            {original ? 'Xem dạng chữ' : 'Xem bản gốc'}
          </button>
        )}
      </div>
      {original ? (
        pictures
      ) : (
        <div className="whitespace-pre-line text-[15px] leading-7 text-brand-ink">{passage}</div>
      )}
    </div>
  );
}
