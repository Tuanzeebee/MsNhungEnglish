'use client';

import { useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { Icon } from '@/components/Icon';
import { browserApi, type Schemas } from '@/lib/api';
import { area, card, danger, field, outline } from '../ui';
import { BulkImport } from './BulkImport';
import { blankQuestion, type ExamInput, type QuestionInput, type SectionInput } from './form';
import { QuestionEditor } from './QuestionEditor';

export function SectionEditor({
  index,
  count,
  section,
  meta,
  onChange,
  onQuestion,
  onRemove,
}: {
  index: number;
  count: number;
  section: SectionInput;
  meta: ExamInput;
  onChange: (patch: Partial<SectionInput>) => void;
  onQuestion: (qi: number, q: QuestionInput | null) => void;
  onRemove: () => void;
}) {
  const [uploading, setUploading] = useState('');
  const numbered = meta.sections.some((s) => s.questions.some((q) => q.number != null));

  async function upload(file: File) {
    setUploading('Đang tải lên...');
    const { data, error } = await browserApi.POST('/v1/uploads/presign', {
      body: { content_type: file.type as Schemas['PresignRequest']['content_type'] },
    });
    if (!data) return setUploading(errorMessage(error));
    const put = await fetch(data.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    }).catch(() => null);
    if (!put?.ok) return setUploading('Tải file thất bại.');
    onChange({ audio_url: data.public_url });
    setUploading('');
  }

  return (
    <section className={`${card} mt-5 p-4 md:p-6`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[18px] font-extrabold text-brand-ink">
          {count > 1 ? `Phần ${index + 1}` : 'Nội dung đề'}
        </h2>
        {meta.skill === 'TOEIC' && (
          <label className="text-[13px] font-bold text-brand-ink">
            Part{' '}
            <select
              value={section.part ?? ''}
              onChange={(e) => onChange({ part: e.target.value ? Number(e.target.value) : null })}
              className="ml-1 h-10 rounded-lg border border-gray-300 bg-white px-2"
            >
              <option value="">–</option>
              {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        )}
        {count > 1 && (
          <button type="button" onClick={onRemove} className={`${danger} ml-auto`}>
            <Icon name="trash" className="h-4 w-4" /> Xóa phần này
          </button>
        )}
      </div>
      <label className="mt-3 block">
        <span className="text-[13px] font-bold text-brand-ink">
          Đoạn văn đọc hiểu (không bắt buộc)
        </span>
        <textarea
          value={section.passage ?? ''}
          onChange={(e) => onChange({ passage: e.target.value })}
          rows={3}
          className={`${area} mt-1`}
          placeholder="Dán đoạn văn nếu là bài đọc hiểu..."
        />
      </label>
      <div className="mt-3">
        <span className="text-[13px] font-bold text-brand-ink">
          Audio bài nghe (không bắt buộc)
        </span>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <input
            aria-label="Link audio"
            value={section.audio_url ?? ''}
            onChange={(e) => onChange({ audio_url: e.target.value })}
            className={`${field} flex-1 min-w-[200px]`}
            placeholder="https://... hoặc tải file lên"
          />
          <label className={`${outline} cursor-pointer has-[:focus-visible]:outline-2`}>
            <Icon name="upload" /> Tải file
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
          </label>
        </div>
        {uploading && <p className="mt-1 text-[12px] text-body">{uploading}</p>}
        {section.audio_url && <audio controls src={section.audio_url} className="mt-2 w-full" />}
      </div>

      <BulkImport
        meta={meta}
        passage={section.passage ?? ''}
        onAdd={(qs) => qs.forEach((q, i) => onQuestion(section.questions.length + i, q))}
      />

      <div className="mt-5 space-y-4">
        {section.questions.map((q, qi) => (
          <QuestionEditor
            key={qi}
            n={qi + 1}
            q={q}
            numbered={numbered}
            onChange={(x) => onQuestion(qi, x)}
            onRemove={() => onQuestion(qi, null)}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => onQuestion(section.questions.length, blankQuestion())}
        className={`${outline} mt-4 w-full sm:w-auto`}
      >
        <Icon name="plus" /> Thêm câu
      </button>
    </section>
  );
}
