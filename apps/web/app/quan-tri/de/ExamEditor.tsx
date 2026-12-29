'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { Icon } from '@/components/Icon';
import { browserApi, type ExamSummary, type Schemas } from '@/lib/api';
import {
  blankExam,
  blankQuestion,
  COVERS,
  input,
  LEVELS,
  SKILLS,
  toInput,
  toPayload,
  type ExamInput,
  type QuestionInput,
  silentListening,
  type SectionInput,
  withoutNumbers,
} from './form';
import { SaleFields } from './SaleFields';
import { SectionEditor } from './SectionEditor';
import { SourcePicker } from './SourcePicker';
import { card, outline, primary, useConfirm } from '../ui';

type Msg = { ok: boolean; text: string; details?: string[] };

/**
 * Create (id null) or edit one exam (-1: the URL held no exam id). Next keeps a page you leave alive but
 * hidden, state included: a new key per visit makes "Tạo đề mới" open an empty form, not the last one.
 */
export function ExamEditor({ id }: { id: number | null }) {
  const [visit, setVisit] = useState(0);
  useEffect(() => () => setVisit((v) => v + 1), []);
  return <Editor key={visit} id={id} />;
}

function Editor({ id }: { id: number | null }) {
  const [examId, setExamId] = useState(id);
  const [form, setForm] = useState<ExamInput>(blankExam);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>(
    id === null ? 'ready' : id > 0 ? 'loading' : 'missing', // -1: not a number in the URL
  );
  const [msg, setMsg] = useState<Msg | null>(null);
  const [saving, setSaving] = useState(false);
  const [wasFree, setWasFree] = useState(false); // published or not, its files have been public
  const [sources, setSources] = useState<ExamSummary[] | null>(null); // set while the picker is open
  const { ask, dialog } = useConfirm();

  useEffect(() => {
    if (id === null || id <= 0) return;
    browserApi
      .GET('/v1/manage/exams/{id}', { params: { path: { id } } })
      .then(({ data, response }) => {
        if (data) {
          setForm(toInput(data));
          setWasFree(data.price_vnd === 0);
          setState('ready');
        } else if (response.status === 404) setState('missing');
        else setMsg({ ok: false, text: 'Không tải được đề, vui lòng tải lại trang.' });
      })
      .catch(() => setMsg({ ok: false, text: 'Không tải được đề, vui lòng tải lại trang.' }));
  }, [id]);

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

  // Nothing is lost on the server until the teacher saves, but typed text is gone: ask, unless it is empty.
  function removeQuestion(si: number, qi: number) {
    const q = form.sections[si].questions[qi];
    if (isBlankQuestion(q)) return setQuestion(si, qi, null);
    ask({
      title: `Xóa câu ${q.number ?? qi + 1}?`,
      body: q.prompt.trim() ? `“${q.prompt.trim().slice(0, 160)}”` : 'Câu này đã có nội dung.',
      action: 'Xóa câu',
      run: () => setQuestion(si, qi, null),
    });
  }
  function removeSection(si: number) {
    const s = form.sections[si];
    const drop = () => setForm((f) => ({ ...f, sections: f.sections.filter((_, i) => i !== si) }));
    if (isBlank(s)) return drop();
    ask({
      title: `Xóa phần ${si + 1}?`,
      body: `Đoạn văn, audio và ${s.questions.length} câu hỏi của phần này sẽ bị xóa cùng.`,
      action: 'Xóa cả phần',
      run: drop,
    });
  }

  async function openPicker() {
    const { data } = await browserApi.GET('/v1/exams').catch(() => ({ data: undefined }));
    if (!data) return setMsg({ ok: false, text: 'Không tải được danh sách đề, vui lòng thử lại.' });
    setSources(data);
  }

  function addCopies(added: SectionInput[], from: string) {
    const n = added.reduce((k, s) => k + s.questions.length, 0);
    const silent = silentListening(added);
    // The blank group a new exam starts with goes away instead of failing validation.
    setForm((f) =>
      withoutNumbers({ ...f, sections: [...f.sections.filter((s) => !isBlank(s)), ...added] }),
    );
    setSources(null);
    setMsg({
      ok: true,
      text:
        `Đã thêm ${added.length} nhóm (${n} câu) từ ${from}. Đề trộn được đánh số lại từ câu 1.` +
        (silent ? ` ${silent} nhóm nghe chưa có audio, cô thêm audio cho các nhóm này.` : ''),
    });
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    const body = toPayload(form);
    const { data, error } = examId
      ? await browserApi.PUT('/v1/exams/{id}', { params: { path: { id: examId } }, body })
      : await browserApi.POST('/v1/exams', { body });
    setSaving(false);
    if (error)
      return setMsg({
        ok: false,
        text: errorMessage(error),
        details: Object.values(error.error.details ?? {}),
      });
    // Take the links the server stored: files of an exam for sale have just moved to the private store.
    setForm((f) => (f === form ? toInput(data) : f));
    setMsg({
      ok: true,
      text: !form.published
        ? 'Đã lưu bản nháp (chưa đăng).'
        : form.price_vnd > 0
          ? 'Đã lưu và mở bán đề.'
          : 'Đã lưu và đăng đề.',
    });
    if (!examId) {
      setExamId(data.id);
      // Same page, new URL: the "saved" message stays and a reload opens this exam.
      window.history.replaceState(null, '', `/quan-tri/de/${data.id}`);
    }
  }

  if (state === 'missing')
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <p className="text-[16px] font-bold text-brand-ink">Không tìm thấy đề.</p>
        <Link href="/quan-tri" className="mt-3 inline-block text-[14px] text-brand font-bold">
          ← Quản lý đề
        </Link>
      </main>
    );

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri" className="text-[14px] text-brand font-bold">
        ← Quản lý đề
      </Link>
      {state === 'loading' && msg ? (
        <p className="mt-4 text-[14px] text-danger" role="alert">
          {msg.text}
        </p>
      ) : state === 'loading' ? (
        <div className="mt-3 h-[420px] rounded-2xl bg-white/70 animate-pulse" />
      ) : (
        <>
          <h1 className="mt-3 text-[26px] font-extrabold text-brand-ink">
            {examId ? 'Sửa đề' : 'Tạo đề mới'}
          </h1>

          <section className={`${card} mt-4 p-4 md:p-6 grid sm:grid-cols-2 gap-4`}>
            <h2 className="sm:col-span-2 text-[18px] font-extrabold text-brand-ink">
              Thông tin đề
            </h2>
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
                    className={`w-11 h-11 rounded-lg border-2 ${cls} ${form.cover === c ? 'border-brand ring-2 ring-brand/20' : 'border-transparent'}`}
                  />
                ))}
              </div>
            </div>
            <label className="sm:col-span-2 flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 text-[14px] font-semibold text-brand-ink hover:border-brand/50 has-[:checked]:border-brand/40 has-[:checked]:bg-brand-soft">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => set({ published: e.target.checked })}
                className="h-5 w-5 shrink-0 accent-brand"
              />
              {form.price_vnd > 0
                ? 'Mở bán. Bỏ chọn để ngừng bán: đề ẩn khỏi cửa hàng, người đã mua vẫn dùng được.'
                : 'Đăng đề (học viên nhìn thấy). Bỏ chọn để lưu bản nháp.'}
            </label>
            <label className="sm:col-span-2 flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 text-[14px] font-semibold text-brand-ink hover:border-brand/50 has-[:checked]:border-brand/40 has-[:checked]:bg-brand-soft">
              <input
                type="checkbox"
                checked={form.visibility === 'members'}
                onChange={(e) => set({ visibility: e.target.checked ? 'members' : 'public' })}
                className="h-5 w-5 shrink-0 accent-brand"
              />
              Chỉ học viên đã đăng nhập mới thấy (dùng cho đề có bản quyền như ETS).
            </label>
          </section>

          <SaleFields form={form} wasFree={wasFree} onChange={set} />

          {form.sections.map((s, si) => (
            <SectionEditor
              key={si}
              index={si}
              count={form.sections.length}
              section={s}
              onChange={(patch) => setSection(si, patch)}
              onQuestion={(qi, q) => (q ? setQuestion(si, qi, q) : removeQuestion(si, qi))}
              onRemove={() => removeSection(si)}
              meta={form}
            />
          ))}
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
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
              className={outline}
            >
              <Icon name="plus" /> Thêm phần (đoạn văn / audio mới)
            </button>
            <button type="button" onClick={openPicker} className={outline}>
              <Icon name="cards" /> Lấy câu từ đề có sẵn
            </button>
          </div>
          {sources && (
            <SourcePicker
              exams={sources}
              excludeId={examId}
              onAdd={addCopies}
              onClose={() => setSources(null)}
            />
          )}

          {/* Always in reach: a TOEIC exam is 200 questions long. */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur">
            {msg && (
              <div
                role={msg.ok ? 'status' : 'alert'}
                className={`mb-2 max-h-40 overflow-y-auto text-[14px] font-semibold ${msg.ok ? 'text-green-700' : 'text-danger'}`}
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
            <div className="flex items-center justify-between gap-3">
              <span className="text-[14px] text-body">
                <b className="text-brand-ink">{questionCount}</b> câu hỏi
              </span>
              <button type="button" onClick={save} disabled={saving} className={primary}>
                <Icon name="save" />
                {saving
                  ? 'Đang lưu…'
                  : !form.published
                    ? 'Lưu bản nháp'
                    : form.price_vnd > 0
                      ? 'Lưu & mở bán'
                      : 'Lưu & đăng đề'}
              </button>
            </div>
          </div>
          {dialog}
        </>
      )}
    </main>
  );
}

/** A group nobody has typed into yet (the one a new exam starts with). */
function isBlank(s: SectionInput): boolean {
  return (
    !s.passage?.trim() &&
    !s.audio_url?.trim() &&
    !s.image_urls?.length &&
    s.questions.every(isBlankQuestion)
  );
}

function isBlankQuestion(q: QuestionInput): boolean {
  return !q.prompt.trim() && !q.explanation?.trim() && q.options.every((o) => !o.content.trim());
}
