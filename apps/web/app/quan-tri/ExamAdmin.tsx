'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type ExamSummary, type FullExam, type Schemas, type User } from '@/lib/api';
import { LETTERS } from '@/lib/format';

type ExamInput = Schemas['ExamInput'];
type SectionInput = Schemas['SectionInput'];
type QuestionInput = Schemas['QuestionInput'];

const SKILLS: Schemas['Skill'][] = [
  'Grammar',
  'Vocabulary',
  'Reading',
  'Listening',
  'Writing',
  'TOEIC',
];
const LEVELS: Schemas['Level'][] = ['Cơ bản', 'Trung cấp', 'Nâng cao'];
const COVERS: { c: Schemas['Cover']; cls: string }[] = [
  { c: 'blue', cls: 'bg-tint-blue' },
  { c: 'mint', cls: 'bg-tint-mint' },
  { c: 'peach', cls: 'bg-tint-peach' },
  { c: 'cream', cls: 'bg-tint-cream' },
];
const input =
  'mt-1 w-full h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';

const blankQuestion = (): QuestionInput => ({
  prompt: '',
  explanation: '',
  options: [0, 1, 2, 3].map((i) => ({ content: '', is_correct: i === 0 })),
});
const blankExam = (): ExamInput => ({
  title: '',
  skill: 'Grammar',
  level: 'Cơ bản',
  minutes: 10,
  cover: 'blue',
  visibility: 'public',
  published: true,
  sections: [{ passage: '', audio_url: '', questions: [blankQuestion()] }],
});

function toInput(e: FullExam): ExamInput {
  return {
    title: e.title,
    skill: e.skill,
    level: e.level,
    minutes: e.minutes,
    cover: e.cover,
    visibility: e.visibility,
    audio_url: e.audio_url,
    published: e.published,
    // Keep the TOEIC fields (from the ETS import) so saving here does not drop them.
    sections: e.sections.map((s) => ({
      passage: s.passage ?? '',
      audio_url: s.audio_url ?? '',
      part: s.part,
      image_urls: s.image_urls,
      audio_start_ms: s.audio_start_ms,
      audio_end_ms: s.audio_end_ms,
      transcript: s.transcript,
      questions: s.questions.map((q) => ({
        prompt: q.prompt,
        explanation: q.explanation,
        options: q.options.map((o) => ({ content: o.content, is_correct: o.is_correct })),
      })),
    })),
  };
}

// Empty passage/audio → null, so the API stores NULL rather than ''.
function toPayload(f: ExamInput): ExamInput {
  return {
    ...f,
    sections: f.sections.map((s) => ({
      ...s,
      passage: s.passage?.trim() || null,
      audio_url: s.audio_url?.trim() || null,
    })),
  };
}

export function ExamAdmin() {
  const [me, setMe] = useState<User | null | undefined>(undefined);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ExamInput>(blankExam);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; details?: string[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);

  const loadExams = useCallback(
    () =>
      browserApi
        .GET('/v1/exams')
        .then(({ data }) => setExams(data ?? []))
        .catch(() =>
          setMsg({ ok: false, text: 'Không tải được danh sách đề, vui lòng tải lại trang.' }),
        ),
    [],
  );

  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => {
        setMe(data ?? null);
        if (data && data.role !== 'student') loadExams();
      })
      .catch(() => setMe(null));
  }, [loadExams]);

  if (me === undefined)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <div className="h-[400px] rounded-2xl bg-white/70 animate-pulse" />
      </main>
    );
  if (!me || me.role === 'student')
    return (
      <main className="mx-auto max-w-[520px] px-4 py-16 text-center">
        <div className="bg-white rounded-2xl p-10">
          <p className="font-bold text-brand-ink">Trang này chỉ dành cho giáo viên.</p>
          {!me && (
            <Link
              href="/dang-nhap?next=/quan-tri"
              className="mt-6 inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
            >
              Đăng nhập
            </Link>
          )}
        </div>
      </main>
    );

  const set = (patch: Partial<ExamInput>) => setForm((f) => ({ ...f, ...patch }));
  const setSection = (si: number, patch: Partial<SectionInput>) =>
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) => (i === si ? { ...s, ...patch } : s)),
    }));
  const setQuestion = (si: number, qi: number, q: QuestionInput | null) =>
    setForm((f) => ({
      ...f,
      sections: f.sections.map((s, i) =>
        i !== si
          ? s
          : {
              ...s,
              questions: !q
                ? s.questions.filter((_, j) => j !== qi)
                : qi >= s.questions.length
                  ? [...s.questions, q]
                  : s.questions.map((x, j) => (j === qi ? q : x)),
            },
      ),
    }));
  const questionCount = form.sections.reduce((n, s) => n + s.questions.length, 0);

  function reset() {
    setEditingId(null);
    setForm(blankExam());
    setMsg(null);
  }

  async function edit(id: number) {
    const { data, error } = await browserApi.GET('/v1/manage/exams/{id}', {
      params: { path: { id } },
    });
    if (!data) return setMsg({ ok: false, text: errorMessage(error) });
    setEditingId(id);
    setForm(toInput(data));
    setMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function remove(id: number) {
    if (deleting !== id) return setDeleting(id); // first click asks, second click deletes
    setDeleting(null);
    const { error } = await browserApi.DELETE('/v1/exams/{id}', { params: { path: { id } } });
    if (error) return setMsg({ ok: false, text: errorMessage(error) });
    if (editingId === id) reset();
    loadExams();
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    const body = toPayload(form);
    const { data, error } = editingId
      ? await browserApi.PUT('/v1/exams/{id}', { params: { path: { id: editingId } }, body })
      : await browserApi.POST('/v1/exams', { body });
    setSaving(false);
    if (error)
      return setMsg({
        ok: false,
        text: errorMessage(error),
        details: Object.values(error.error.details ?? {}),
      });
    setEditingId(data.id);
    setMsg({
      ok: true,
      text: form.published ? 'Đã lưu và đăng đề.' : 'Đã lưu bản nháp (chưa đăng).',
    });
    loadExams();
  }

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="mb-4 flex justify-end">
        <Link
          href="/quan-tri/nhap-de"
          className="inline-flex h-10 px-4 items-center rounded-md bg-white text-brand font-bold text-[14px] shadow-sm hover:bg-brand-sky"
        >
          Nhập đề ETS (cả sách)
        </Link>
      </div>
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <section className="bg-white rounded-2xl shadow-sm p-6">
          <div className="flex items-center justify-between">
            <h1 className="text-[24px] font-extrabold text-brand-ink">
              {editingId ? 'Sửa đề' : 'Tạo đề mới'}
            </h1>
            <button onClick={reset} className="text-[13px] font-bold text-body hover:text-brand">
              Làm mới form
            </button>
          </div>

          <div className="mt-5 grid sm:grid-cols-2 gap-4">
            <label className="sm:col-span-2 block">
              <span className="text-[13px] font-bold text-brand-ink">Tên đề *</span>
              <input
                value={form.title}
                onChange={(e) => set({ title: e.target.value })}
                className={input}
                placeholder="VD: Thì hiện tại đơn - Đề số 2"
              />
            </label>
            <label className="block">
              <span className="text-[13px] font-bold text-brand-ink">Kỹ năng</span>
              <select
                value={form.skill}
                onChange={(e) => set({ skill: e.target.value as Schemas['Skill'] })}
                className={input}
              >
                {SKILLS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[13px] font-bold text-brand-ink">Trình độ</span>
              <select
                value={form.level}
                onChange={(e) => set({ level: e.target.value as Schemas['Level'] })}
                className={input}
              >
                {LEVELS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[13px] font-bold text-brand-ink">Thời gian (phút)</span>
              <input
                type="number"
                min={1}
                max={300}
                value={form.minutes}
                onChange={(e) => set({ minutes: Number(e.target.value) })}
                className={input}
              />
            </label>
            <div>
              <span className="text-[13px] font-bold text-brand-ink">Màu ảnh bìa</span>
              <div className="mt-1 flex gap-2">
                {COVERS.map(({ c, cls }) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Màu ${c}`}
                    aria-pressed={form.cover === c}
                    onClick={() => set({ cover: c })}
                    className={`w-10 h-10 rounded-md border-2 ${cls} ${form.cover === c ? 'border-brand' : 'border-transparent'}`}
                  />
                ))}
              </div>
            </div>
            <label className="sm:col-span-2 flex items-center gap-2 text-[14px] font-semibold text-brand-ink">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => set({ published: e.target.checked })}
                className="w-4 h-4 accent-brand"
              />
              Đăng đề (học viên nhìn thấy). Bỏ chọn để lưu bản nháp.
            </label>
            <label className="sm:col-span-2 flex items-center gap-2 text-[14px] font-semibold text-brand-ink">
              <input
                type="checkbox"
                checked={form.visibility === 'members'}
                onChange={(e) => set({ visibility: e.target.checked ? 'members' : 'public' })}
                className="w-4 h-4 accent-brand"
              />
              Chỉ học viên đã đăng nhập mới thấy (dùng cho đề có bản quyền như ETS).
            </label>
          </div>

          {form.sections.map((s, si) => (
            <SectionEditor
              key={si}
              index={si}
              count={form.sections.length}
              section={s}
              onChange={(patch) => setSection(si, patch)}
              onQuestion={(qi, q) => setQuestion(si, qi, q)}
              onRemove={() =>
                setForm((f) => ({ ...f, sections: f.sections.filter((_, i) => i !== si) }))
              }
              meta={form}
            />
          ))}
          <button
            type="button"
            onClick={() =>
              set({
                sections: [
                  ...form.sections,
                  { passage: '', audio_url: '', questions: [blankQuestion()] },
                ],
              })
            }
            className="mt-4 w-full h-10 rounded-md border border-dashed border-brand text-brand font-bold text-[13px] hover:bg-brand-soft"
          >
            + Thêm phần (đoạn văn / audio mới)
          </button>

          <div className="mt-6 pt-5 border-t border-gray-200 flex flex-wrap items-center gap-3">
            <button
              onClick={save}
              disabled={saving}
              className="h-11 px-6 rounded-md bg-brand text-white font-extrabold hover:bg-brand-dark disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : form.published ? 'Lưu & đăng đề' : 'Lưu bản nháp'}
            </button>
            <span className="text-[14px] text-body">{questionCount} câu hỏi</span>
            {msg && (
              <div
                role="status"
                className={`w-full text-[14px] font-semibold ${msg.ok ? 'text-green-600' : 'text-red-600'}`}
              >
                {msg.text}
                {msg.details && msg.details.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 font-normal">
                    {msg.details.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>

        <aside className="bg-white rounded-2xl shadow-sm p-5 lg:sticky lg:top-24">
          <h2 className="font-extrabold text-brand-ink">Đề đã tạo ({exams.length})</h2>
          <div className="mt-4 space-y-3">
            {exams.map((e) => (
              <div
                key={e.id}
                className={`rounded-lg border p-3 ${editingId === e.id ? 'border-brand bg-brand-soft' : 'border-gray-200'}`}
              >
                <p className="font-bold text-[14px] text-brand-ink leading-snug">{e.title}</p>
                <p className="mt-1 text-[12px] text-body">
                  {e.skill} · {e.question_count} câu · {e.minutes} phút
                  {!e.published && <span className="ml-1 font-bold text-amber-600">· Nháp</span>}
                  {e.is_sample && (
                    <span className="ml-1 font-bold text-tint-cream-ink">· Đề mẫu</span>
                  )}
                </p>
                <div className="mt-2 flex gap-3 text-[12px] font-bold">
                  <button onClick={() => edit(e.id)} className="text-brand">
                    Sửa
                  </button>
                  <Link href={`/lam-bai/${e.id}`} className="text-brand">
                    Xem thử
                  </Link>
                  <button
                    onClick={() => remove(e.id)}
                    onBlur={() => setDeleting(null)}
                    className="text-red-600 ml-auto"
                  >
                    {deleting === e.id ? 'Bấm lần nữa để xóa' : 'Xóa'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}

function SectionEditor({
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
    <div className="mt-6 rounded-xl border border-gray-200 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-extrabold text-brand-ink">
          {count > 1 ? `Phần ${index + 1}` : 'Nội dung đề'}
        </h2>
        {meta.skill === 'TOEIC' && (
          <label className="text-[13px] font-bold text-brand-ink">
            Part{' '}
            <select
              value={section.part ?? ''}
              onChange={(e) => onChange({ part: e.target.value ? Number(e.target.value) : null })}
              className="ml-1 h-8 rounded-md border border-gray-300 px-2"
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
          <button onClick={onRemove} className="text-[12px] font-bold text-red-600">
            Xóa phần này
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
          className="mt-1 w-full rounded-md border border-gray-300 p-3 text-[14px]"
          placeholder="Dán đoạn văn nếu là bài đọc hiểu..."
        />
      </label>
      <div className="mt-3">
        <span className="text-[13px] font-bold text-brand-ink">
          Audio bài nghe (không bắt buộc)
        </span>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <input
            value={section.audio_url ?? ''}
            onChange={(e) => onChange({ audio_url: e.target.value })}
            className="flex-1 min-w-[200px] h-10 rounded-md border border-gray-300 px-3 text-[13px]"
            placeholder="https://... hoặc tải file lên"
          />
          <label className="h-10 px-3 inline-flex items-center rounded-md border border-brand text-brand text-[13px] font-bold cursor-pointer hover:bg-brand-soft">
            Tải file
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav"
              className="hidden"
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
            onChange={(x) => onQuestion(qi, x)}
            onRemove={() => onQuestion(qi, null)}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => onQuestion(section.questions.length, blankQuestion())}
        className="mt-4 h-9 px-4 rounded-md border border-brand text-brand font-bold text-[13px] hover:bg-brand-soft"
      >
        + Thêm câu
      </button>
    </div>
  );
}

function QuestionEditor({
  n,
  q,
  onChange,
  onRemove,
}: {
  n: number;
  q: QuestionInput;
  onChange: (q: QuestionInput) => void;
  onRemove: () => void;
}) {
  const radioName = useId();
  const setOpt = (k: number, patch: Partial<QuestionInput['options'][number]>) =>
    onChange({
      ...q,
      options: q.options.map((o, i) =>
        i === k ? { ...o, ...patch } : patch.is_correct ? { ...o, is_correct: false } : o,
      ),
    });
  return (
    <div className="rounded-lg bg-gray-50 p-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-bold text-brand">Câu {n}</p>
        <button onClick={onRemove} className="text-[12px] font-bold text-red-600">
          Xóa câu
        </button>
      </div>
      <textarea
        value={q.prompt}
        onChange={(e) => onChange({ ...q, prompt: e.target.value })}
        rows={2}
        placeholder="Nội dung câu hỏi"
        className="mt-2 w-full rounded-md border border-gray-300 p-2 text-[14px] bg-white"
      />
      <div className="mt-2 space-y-2">
        {q.options.map((o, k) => (
          <div key={k} className="flex items-center gap-2">
            <input
              type="radio"
              name={radioName}
              checked={o.is_correct}
              onChange={() => setOpt(k, { is_correct: true })}
              aria-label={`Đáp án đúng ${LETTERS[k]}`}
              className="w-4 h-4 accent-green-600"
            />
            <span className="w-5 text-[13px] font-bold text-brand-ink">{LETTERS[k]}.</span>
            <input
              value={o.content}
              onChange={(e) => setOpt(k, { content: e.target.value })}
              className="flex-1 h-9 rounded-md border border-gray-300 px-2 text-[14px] bg-white"
            />
            {q.options.length > 2 && (
              <button
                onClick={() => onChange({ ...q, options: q.options.filter((_, i) => i !== k) })}
                aria-label="Xóa đáp án"
                className="text-gray-400 hover:text-red-600 px-1"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {q.options.length < 6 && (
        <button
          onClick={() =>
            onChange({ ...q, options: [...q.options, { content: '', is_correct: false }] })
          }
          className="mt-2 text-[12px] font-bold text-brand"
        >
          + Thêm đáp án
        </button>
      )}
      <input
        value={q.explanation}
        onChange={(e) => onChange({ ...q, explanation: e.target.value })}
        placeholder="Giải thích (không bắt buộc)"
        className="mt-2 w-full h-9 rounded-md border border-gray-300 px-2 text-[13px] bg-white"
      />
    </div>
  );
}

// Paste questions from Word. The server parses them (dry_run) so the rules match `make import-exam`.
function BulkImport({
  meta,
  passage,
  onAdd,
}: {
  meta: ExamInput;
  passage: string;
  onAdd: (qs: QuestionInput[]) => void;
}) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<Schemas['ImportResponse'] | null>(null);
  const [error, setError] = useState('');

  async function check() {
    setError('');
    const { data, error } = await browserApi.POST('/v1/exams/import', {
      body: {
        title: meta.title || 'Nháp',
        skill: meta.skill,
        level: meta.level,
        minutes: meta.minutes || 10,
        passage: passage || null,
        text,
        dry_run: true,
      },
    });
    if (!data) return setError(errorMessage(error));
    setPreview(data);
  }

  return (
    <details className="mt-4 rounded-xl border border-brand/30 bg-brand-soft">
      <summary className="cursor-pointer px-4 py-3 font-bold text-brand">
        Nhập nhanh nhiều câu (dán từ Word)
      </summary>
      <div className="px-4 pb-4">
        <p className="text-[13px] text-body">
          Mỗi câu cách nhau 1 dòng trống. Đánh dấu <b>*</b> trước đáp án đúng. Dòng &quot;Giải
          thích:&quot; không bắt buộc.
        </p>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
          rows={9}
          className="mt-2 w-full rounded-md border border-gray-300 p-3 text-[13px] font-mono bg-white"
          placeholder={
            '1. She ___ to school every day.\nA. go\n*B. goes\nC. going\nD. gone\nGiải thích: Chủ ngữ số ít → goes.\n\n2. I have lived here ___ 2019.\nA. for\n*B. since\nC. in\nD. from'
          }
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={check}
            disabled={!text.trim()}
            className="h-9 px-4 rounded-md border border-brand text-brand bg-white font-bold text-[13px] disabled:opacity-50"
          >
            Kiểm tra
          </button>
          {preview && preview.questions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onAdd(preview.questions);
                setText('');
                setPreview(null);
              }}
              className="h-9 px-4 rounded-md bg-brand text-white font-bold text-[13px]"
            >
              Thêm {preview.questions.length} câu vào đề
            </button>
          )}
          {error && <span className="text-[13px] font-semibold text-red-600">{error}</span>}
        </div>
        {preview && (
          <div className="mt-3 text-[13px]">
            <p className="font-semibold text-green-700">Đọc được {preview.questions.length} câu.</p>
            {preview.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-red-600">
                {preview.errors.map((e) => (
                  <li key={e.block}>
                    Khối {e.block}: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
