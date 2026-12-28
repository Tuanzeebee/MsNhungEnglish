'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { Icon } from '@/components/Icon';
import { browserApi } from '@/lib/api';
import { LEVELS, SKILLS } from '../../../de/form';
import { area as field, card, outline, primary, quiet, rowBtn, useConfirm } from '../../../ui';
import { BUSY, DRAFT_STATUS } from '../../status';
import { AudioMarkEditor } from './AudioMarkEditor';
import { CropEditor } from './CropEditor';
import { PageSnippet, QuestionEditor } from './QuestionEditor';
import {
  anchor,
  clearKind,
  clearOnEdit,
  ownerPath,
  partLabel,
  questionPath,
  sectionPath,
  withNumbers,
  type Box,
  type Content,
  type Draft,
  type Flag,
  type Question,
  type Section,
} from './review';

function blankQuestion(part: number | null | undefined): Question {
  const n = part === 2 ? 3 : 4;
  const letters = part === 1 || part === 2;
  return {
    prompt: '',
    explanation: '',
    options: Array.from({ length: n }, (_, i) => ({
      content: letters ? 'ABCD'[i] : '',
      is_correct: false,
    })),
  };
}

function FlagList({ flags, onDismiss }: { flags: Flag[]; onDismiss: (f: Flag) => void }) {
  if (flags.length === 0) return null;
  return (
    <ul className="space-y-1">
      {flags.map((f, i) => (
        <li
          key={`${f.kind}-${i}`}
          className="flex flex-wrap items-center gap-2 rounded-lg bg-tint-cream px-3 py-2 text-[13px] text-brand-ink"
        >
          <span className="flex-1 min-w-[200px]">{f.message}</span>
          <button type="button" onClick={() => onDismiss(f)} className={`${rowBtn} bg-white`}>
            <Icon name="check" className="h-4 w-4" />
            Đã kiểm tra
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Review screen for one imported test: fix flagged questions, crops and audio marks, then publish. */
export function DraftReview({ id }: { id: number }) {
  const [data, setData] = useState<Draft | null | undefined>(undefined);
  const [content, setContent] = useState<Content | null>(null);
  const [flags, setFlags] = useState<Flag[]>([]);
  const [dirty, setDirty] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { ask, dialog } = useConfirm();
  const [crop, setCrop] = useState<{ si: number; source: number | null } | null>(null);

  const apply = useCallback((d: Draft) => {
    setData(d);
    setContent(d.draft ? withNumbers(d.draft) : null);
    setFlags(d.flags);
    setDirty(false);
  }, []);
  const path = { params: { path: { id } } };

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/import-drafts/{id}', { params: { path: { id } } })
        .then(({ data: d }) => (d ? apply(d) : setData(null)))
        .catch(() => {}),
    [id, apply],
  );
  useEffect(() => {
    load();
  }, [load]);

  const working = !!data && BUSY.has(data.status);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [working, load]);

  if (data === undefined)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <div className="h-[400px] rounded-2xl bg-white/70 animate-pulse" />
      </main>
    );
  if (!data)
    return (
      <main className="mx-auto max-w-site px-4 py-16 text-center">
        <p className="font-bold text-brand-ink">Không tìm thấy bản nháp này.</p>
      </main>
    );

  const editable = (data.status === 'ready' || data.status === 'failed') && !!content;

  function fail(error: unknown) {
    const details =
      (error as { error?: { details?: Record<string, string> } }).error?.details ?? {};
    setErrors(details);
    setMsg({ ok: false, text: errorMessage(error) });
    const first = Object.keys(details).map(ownerPath).find(Boolean);
    if (first) {
      setShowAll(true);
      setTimeout(
        () =>
          document
            .getElementById(anchor(first))
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        50,
      );
    }
  }

  async function save(next: Content | null = content, nextFlags: Flag[] = flags) {
    if (!next) return null;
    const { data: d, error } = await browserApi.PUT('/v1/import-drafts/{id}', {
      ...path,
      body: { draft: next, flags: nextFlags },
    });
    if (error) {
      fail(error);
      return null;
    }
    apply(d);
    return d;
  }

  async function run(name: string, fn: () => Promise<unknown>) {
    setBusy(name);
    setMsg(null);
    setErrors({});
    await fn();
    setBusy(null);
  }

  function update(fn: (c: Content) => Content) {
    setContent((c) => c && fn(c));
    setDirty(true);
  }
  function setSection(si: number, fn: (s: Section) => Section) {
    update((c) => ({
      ...c,
      exam: { ...c.exam, sections: c.exam.sections.map((s, k) => (k === si ? fn(s) : s)) },
    }));
  }
  function setQuestion(si: number, qi: number, q: Question) {
    setSection(si, (s) => ({ ...s, questions: s.questions.map((x, k) => (k === qi ? q : x)) }));
    setFlags((f) => clearOnEdit(f, questionPath(si, qi)));
  }
  function dismiss(f: Flag) {
    setFlags((fs) => fs.filter((x) => x !== f));
    setDirty(true);
  }

  function publish() {
    if (!flags.length) return void doPublish();
    ask({
      title: `Còn ${flags.length} chỗ chưa kiểm tra`,
      body: 'Đề có thể còn câu sai hoặc thiếu đáp án. Cô vẫn muốn tạo đề luôn?',
      action: 'Vẫn tạo đề',
      tone: 'primary',
      run: () => void doPublish(),
    });
  }
  const doPublish = () =>
    run('publish', async () => {
      if (dirty && !(await save())) return;
      const { data: exam, error } = await browserApi.POST('/v1/import-drafts/{id}/publish', path);
      if (error) return fail(error);
      setMsg({
        ok: true,
        text: (
          <>
            Đã tạo đề.{' '}
            <Link href={`/lam-bai/${exam.id}`} className="font-bold underline">
              Mở đề
            </Link>
          </>
        ),
      });
      load();
    });

  const retry = () =>
    ask({
      title: 'Đọc lại đề từ đầu?',
      body: 'Mọi chỉnh sửa của cô trên bản nháp này sẽ mất. Trang đã đọc không tốn thêm lượt AI.',
      action: 'Đọc lại',
      run: () => void doRetry(),
    });
  const doRetry = () =>
    run('retry', async () => {
      const { data: d, error } = await browserApi.POST('/v1/import-drafts/{id}/retry', path);
      if (error) return fail(error);
      apply(d);
    });

  const askAi = (action: 'fix' | 'translate') =>
    run('ai', async () => {
      if (dirty && !(await save())) return;
      const { data: d, error } = await browserApi.POST('/v1/import-drafts/{id}/ai', {
        ...path,
        body: { action },
      });
      if (error) return fail(error);
      apply(d);
    });

  const doCrop = (pageKey: string, box: Box) =>
    run('crop', async () => {
      if (!crop || !content) return;
      let c = content;
      let index = crop.source;
      if (index == null) {
        // A photo the worker could not cut: a new source appended to the section's images.
        const image = (c.exam.sections[crop.si].image_urls ?? []).length;
        c = {
          ...c,
          sources: [
            ...c.sources,
            { section: crop.si, question: null, image, kind: 'photo', page_key: pageKey, box },
          ],
        };
        index = c.sources.length - 1;
      }
      if ((dirty || c !== content) && !(await save(c))) return;
      const { data: d, error } = await browserApi.POST('/v1/import-drafts/{id}/recrop', {
        ...path,
        body: { source_index: index, box },
      });
      if (error) return fail(error);
      const rest = clearKind(d.flags, sectionPath(crop.si), 'missing_photo');
      if (rest.length !== d.flags.length && d.draft) await save(d.draft, rest);
      else apply(d);
      setCrop(null);
    });

  const sections = content?.exam.sections ?? [];
  const sources = (content?.sources ?? []).map((s, i) => ({ ...s, i }));
  const pageUrl = (key: string) => data.page_base_url + key;
  const pages = (content?.pages ?? []).map((key) => ({ key, url: pageUrl(key) }));
  const hasIssue = (p: string) =>
    flags.some((f) => f.path === p || f.path.startsWith(p + '.')) ||
    Object.keys(errors).some((k) => ownerPath(k) === p || ownerPath(k).startsWith(p + '.'));
  const general = flags.filter((f) => !f.path.startsWith('sections['));
  const notesFor = (p: string) => data.notes.filter((n) => n.path === p);
  const errorsFor = (p: string) =>
    Object.entries(errors)
      .filter(([k]) => ownerPath(k) === p)
      .map(([, v]) => v);
  // The number printed in the test book (from the worker), else the position counted from the start.
  const numberOf = (si: number, qi: number) =>
    sections[si].questions[qi]?.number ??
    sources.find((x) => x.section === si && x.question === qi)?.number ??
    1 + sections.slice(0, si).reduce((n, x) => n + x.questions.length, 0) + qi;

  const numbered = sections.some((s) => s.questions.some((q) => q.number != null));

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href={`/quan-tri/nhap-de/${data.book_id}`} className="text-[14px] text-brand font-bold">
        ← Sách đề
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold text-brand-ink">
            {content && content.exam.skill !== 'TOEIC' ? 'Duyệt đề' : `Duyệt Test ${data.test_no}`}
          </h1>
          <p className="text-[14px] text-body">
            {DRAFT_STATUS[data.status]} · còn{' '}
            <strong className="text-brand-ink">{flags.length}</strong> chỗ cần xem
            {dirty && ' · chưa lưu'}
          </p>
        </div>
        {/* Up here, far from Lưu and Tạo đề: it throws the teacher's edits away. */}
        {(data.status === 'ready' || data.status === 'failed') && (
          <button type="button" disabled={busy !== null} onClick={retry} className={quiet}>
            <Icon name="refresh" className="h-4 w-4" /> Đọc lại từ đầu
          </button>
        )}
      </div>

      {data.error && (
        <p className="mt-4 text-[14px] text-danger" role="alert">
          {data.error}
        </p>
      )}
      {notesFor('').map((n, i) => (
        <p key={i} className="mt-2 text-[14px] text-body">
          {n.text}
        </p>
      ))}
      {working && (
        <p className="mt-4 text-[14px] text-body">
          Máy đang xử lý bản nháp này, trang tự cập nhật mỗi 3 giây.
        </p>
      )}
      {data.status === 'published' && data.exam_id != null && (
        <p className="mt-4 text-[14px] text-body">
          Bản nháp đã thành đề.{' '}
          <Link href={`/lam-bai/${data.exam_id}`} className="font-bold text-brand underline">
            Mở đề
          </Link>
        </p>
      )}

      {editable && content && (
        <div className="mt-4 space-y-4">
          <section className={`${card} p-4 sm:p-6 space-y-3`}>
            <label className="block text-[13px] text-body">
              Tên đề
              <input
                className={`${field} mt-1`}
                value={content.exam.title}
                onChange={(e) =>
                  update((c) => ({ ...c, exam: { ...c.exam, title: e.target.value } }))
                }
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-[13px] text-body">
                Kỹ năng
                <select
                  className={`${field} mt-1 bg-white`}
                  value={content.exam.skill}
                  onChange={(e) =>
                    update((c) => ({
                      ...c,
                      exam: { ...c.exam, skill: e.target.value as Content['exam']['skill'] },
                    }))
                  }
                >
                  {SKILLS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="block text-[13px] text-body">
                Trình độ
                <select
                  className={`${field} mt-1 bg-white`}
                  value={content.exam.level}
                  onChange={(e) =>
                    update((c) => ({
                      ...c,
                      exam: { ...c.exam, level: e.target.value as Content['exam']['level'] },
                    }))
                  }
                >
                  {LEVELS.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="block text-[13px] text-body">
                Thời gian (phút)
                <input
                  type="number"
                  min={1}
                  max={300}
                  className={`${field} mt-1`}
                  value={content.exam.minutes}
                  onChange={(e) =>
                    update((c) => ({
                      ...c,
                      exam: { ...c.exam, minutes: Number(e.target.value) },
                    }))
                  }
                />
              </label>
            </div>
            <FlagList flags={general} onDismiss={dismiss} />
          </section>

          {sections.map((s, si) => {
            const sp = sectionPath(si);
            if (!showAll && !hasIssue(sp)) return null;
            const own = flags.filter((f) => f.path === sp);
            const images = sources.filter(
              (x) => x.section === si && x.image != null && x.kind !== 'question',
            );
            const listening = s.part != null && s.part <= 4;
            // Part 2 and 5 never have pictures
            const canAddPhoto = pages.length > 0 && s.part !== 2 && s.part !== 5;
            const first = numberOf(si, 0);
            const last = numberOf(si, s.questions.length - 1);
            const shown = s.questions
              .map((q, qi) => ({ q, qi }))
              .filter(({ qi }) => showAll || hasIssue(questionPath(si, qi)));
            return (
              <section
                key={si}
                id={anchor(sp)}
                className={`${card} p-4 sm:p-6 space-y-4 scroll-mt-32`}
              >
                <h2 className="text-[17px] font-extrabold text-brand-ink">
                  {partLabel(s.part, content.exam.skill, first)}
                  {s.part || content.exam.skill === 'TOEIC' ? ` · Câu ${first}` : ''}
                  {last > first && `–${last}`}
                </h2>
                <FlagList flags={own} onDismiss={dismiss} />
                {errorsFor(sp).map((e) => (
                  <p key={e} className="text-[13px] text-danger" role="alert">
                    {e}
                  </p>
                ))}
                {notesFor(sp).map((n, i) => (
                  <p
                    key={i}
                    className="rounded-md bg-tint-mint px-3 py-1.5 text-[13px] text-brand-ink"
                  >
                    {n.text}
                  </p>
                ))}

                {((s.image_urls ?? []).length > 0 || canAddPhoto) && (
                  <div className="flex flex-wrap gap-3">
                    {(s.image_urls ?? []).map((url, k) => {
                      const src = images.find((x) => x.image === k);
                      return (
                        <div key={url + k} className="w-[220px] space-y-1">
                          <Image
                            src={url}
                            alt={`Ảnh ${k + 1} của nhóm câu`}
                            width={440}
                            height={330}
                            sizes="220px"
                            unoptimized
                            className="w-full h-auto rounded border border-gray-200"
                          />
                          {src && (
                            <button
                              type="button"
                              onClick={() => setCrop({ si, source: src.i })}
                              className={rowBtn}
                            >
                              <Icon name="pencil" className="h-4 w-4" />
                              Cắt lại ảnh này
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {canAddPhoto && (
                      <button
                        type="button"
                        onClick={() => setCrop({ si, source: null })}
                        className={`${outline} self-start`}
                      >
                        <Icon name="plus" /> Thêm ảnh từ trang gốc
                      </button>
                    )}
                  </div>
                )}
                {crop?.si === si &&
                  (() => {
                    const src = crop.source != null ? sources[crop.source] : null;
                    const list = src ? [{ key: src.page_key, url: pageUrl(src.page_key) }] : pages;
                    return (
                      <CropEditor
                        key={crop.source ?? 'new'}
                        pages={list}
                        pageKey={src?.page_key ?? list[0]?.key ?? ''}
                        box={(src?.box as Box | undefined) ?? null}
                        busy={busy === 'crop'}
                        onCrop={doCrop}
                        onCancel={() => setCrop(null)}
                      />
                    );
                  })()}

                {s.passage != null && (
                  <label className="block text-[13px] text-body">
                    Đoạn văn (AI đọc)
                    <textarea
                      className={`${field} mt-1`}
                      rows={6}
                      value={s.passage}
                      onChange={(e) => setSection(si, (x) => ({ ...x, passage: e.target.value }))}
                    />
                  </label>
                )}
                {listening && (
                  <div className="space-y-2">
                    <p className="text-[13px] font-bold text-brand-ink">Mốc audio</p>
                    <AudioMarkEditor
                      audioUrl={content.exam.audio_url}
                      startMs={s.audio_start_ms}
                      endMs={s.audio_end_ms}
                      onChange={(a, b) => {
                        setSection(si, (x) => ({ ...x, audio_start_ms: a, audio_end_ms: b }));
                        setFlags((f) => clearKind(f, sp, 'missing_audio_mark'));
                      }}
                    />
                    {s.transcript ? (
                      <details className="text-[13px] text-body">
                        <summary className="cursor-pointer font-bold text-brand">
                          Transcript
                        </summary>
                        <textarea
                          className={`${field} mt-1`}
                          rows={6}
                          value={s.transcript}
                          onChange={(e) =>
                            setSection(si, (x) => ({ ...x, transcript: e.target.value }))
                          }
                        />
                      </details>
                    ) : null}
                  </div>
                )}

                {shown.map(({ q, qi }) => {
                  const qp = questionPath(si, qi);
                  const src = sources.find((x) => x.section === si && x.question === qi);
                  return (
                    <div
                      key={qi}
                      id={anchor(qp)}
                      className="border-t border-gray-100 pt-4 space-y-2 scroll-mt-32"
                    >
                      <FlagList flags={flags.filter((f) => f.path === qp)} onDismiss={dismiss} />
                      {errorsFor(qp).map((e) => (
                        <p key={e} className="text-[13px] text-danger" role="alert">
                          {e}
                        </p>
                      ))}
                      {notesFor(qp).map((n, i) => (
                        <p
                          key={i}
                          className="rounded-md bg-tint-mint px-3 py-1.5 text-[13px] text-brand-ink"
                        >
                          {n.text}
                        </p>
                      ))}
                      <div className="flex flex-wrap gap-4">
                        {src && <PageSnippet url={pageUrl(src.page_key)} box={src.box as Box} />}
                        <QuestionEditor
                          label={`Câu ${numberOf(si, qi)}`}
                          part={s.part}
                          question={q}
                          numbered={numbered}
                          onChange={(next) => setQuestion(si, qi, next)}
                        />
                      </div>
                    </div>
                  );
                })}
                {!showAll && shown.length < s.questions.length && (
                  <p className="text-[13px] text-body">
                    {s.questions.length - shown.length} câu khác trong nhóm không có cờ.
                  </p>
                )}
                {showAll && (
                  <button
                    type="button"
                    onClick={() =>
                      setSection(si, (x) => ({
                        ...x,
                        questions: [...x.questions, blankQuestion(x.part)],
                      }))
                    }
                    className={outline}
                  >
                    <Icon name="plus" /> Thêm câu vào nhóm này
                  </button>
                )}
              </section>
            );
          })}
          {!showAll && flags.length === 0 && Object.keys(errors).length === 0 && (
            <p className="rounded-2xl border border-gray-200 bg-white p-6 text-[14px] text-body">
              Không còn chỗ nào bị đánh dấu. Bấm “Tạo đề” để đăng.
            </p>
          )}
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur">
        {msg && (
          <p
            className={`mb-2 text-[14px] ${msg.ok ? 'text-green-700' : 'text-danger'}`}
            role={msg.ok ? 'status' : 'alert'}
          >
            {msg.text}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-[14px] text-body max-sm:w-full">
            Còn <strong className="text-brand-ink">{flags.length}</strong> chỗ cần xem
            {dirty && ' · chưa lưu'}
          </span>
          <button
            type="button"
            aria-pressed={showAll}
            onClick={() => setShowAll((v) => !v)}
            className={quiet}
          >
            {showAll ? 'Chỉ câu bị đánh dấu' : 'Xem tất cả câu'}
          </button>
          {data.ai_enabled && editable && (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => askAi('fix')}
                className={rowBtn}
              >
                AI kiểm tra
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => askAi('translate')}
                className={rowBtn}
              >
                Dịch lời giải
              </button>
            </>
          )}
          {editable && (
            <>
              <button
                type="button"
                disabled={busy !== null || !dirty}
                onClick={() => run('save', () => save())}
                className={outline}
              >
                <Icon name="save" />
                {busy === 'save' ? 'Đang lưu…' : 'Lưu'}
              </button>
              <button
                type="button"
                disabled={busy !== null || data.status !== 'ready'}
                onClick={publish}
                className={primary}
              >
                <Icon name="check" />
                {busy === 'publish' ? 'Đang tạo…' : 'Tạo đề'}
              </button>
            </>
          )}
        </div>
      </div>
      {dialog}
    </main>
  );
}
