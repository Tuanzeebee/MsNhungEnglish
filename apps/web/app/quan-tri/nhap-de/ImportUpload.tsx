'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { Icon } from '@/components/Icon';
import { browserApi, type Schemas } from '@/lib/api';
import { card, danger, field, primary, rowBtn, useConfirm } from '../ui';
import { BOOK_STATUS, statusTone } from './status';

type ContentType = Schemas['PresignRequest']['content_type'];
type Kind = Schemas['ImportKind'];
type SlotName = 'exam' | 'key' | 'audio' | 'book';

const TYPES: Record<string, ContentType> = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
// macOS/Windows folder junk: never uploaded, never listed.
const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)$|(^|\/)__MACOSX\//i;

const DOCS = '.pdf,.jpg,.jpeg,.png,.webp';
const KINDS: { id: Kind; label: string; hint: string }[] = [
  {
    id: 'reading',
    label: 'TOEIC – Reading',
    hint: 'Câu 101–200, 75 phút. Cần file đề, thêm đáp án nếu có.',
  },
  {
    id: 'listening',
    label: 'TOEIC – Listening',
    hint: 'Câu 1–100, 45 phút. Cần file đề và audio, thêm đáp án nếu có.',
  },
  { id: 'book', label: 'TOEIC – Cả sách', hint: 'Nhiều Test một lúc, mỗi Test đủ 200 câu.' },
  {
    id: 'custom',
    label: 'Đề tự soạn',
    hint: 'PDF hoặc ảnh đề, thêm trang đáp án nếu có. File Word: trong Word chọn Lưu thành PDF rồi tải lên.',
  },
];
/** What each kind uploads; the folder name keeps two files of the same name apart. */
const SLOTS: Record<Kind, [SlotName, string][]> = {
  reading: [
    ['exam', 'Đề/'],
    ['key', 'Đáp án/'],
  ],
  listening: [
    ['exam', 'Đề/'],
    ['audio', 'Audio/'],
    ['key', 'Đáp án/'],
  ],
  book: [['book', '']],
  custom: [
    ['exam', 'Đề/'],
    ['key', 'Đáp án/'],
  ],
};

const NOTHING: Record<SlotName, File[]> = { exam: [], key: [], audio: [], book: [] };

const pathOf = (f: File) => f.webkitRelativePath || f.name;
const sameFile = (f: File) => `${pathOf(f)}|${f.size}|${f.lastModified}`;
/** The title suggested for a pick: the folder's name, or the first file's without its extension. */
function nameOf(files: File[]) {
  const first = files[0];
  if (!first) return '';
  const name = first.webkitRelativePath
    ? first.webkitRelativePath.split('/')[0]
    : first.name.replace(/\.(zip|pdf|jpe?g|png|webp)$/i, '');
  return name.normalize('NFC');
}
const typeOf = (f: File): ContentType | undefined =>
  TYPES[f.name.split('.').pop()?.toLowerCase() ?? ''];

function mb(bytes: number) {
  return `${(bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
}

/** PUT with upload progress (fetch cannot report it). */
function putFile(url: string, file: File, type: string, onBytes: (n: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', type);
    xhr.upload.onprogress = (e) => onBytes(e.loaded);
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

function Slot({
  label,
  hint,
  files,
  onPick,
  onRemove,
  folder,
  ...input
}: {
  label: string;
  hint: string;
  files: File[];
  onPick: (list: FileList | null) => void;
  onRemove: (gone: File[]) => void;
  folder?: boolean;
  accept?: string;
  multiple?: boolean;
  disabled: boolean;
}) {
  return (
    <div>
      <label className="block rounded-xl border-2 border-dashed border-brand/30 bg-brand-soft/50 p-5 text-center cursor-pointer hover:border-brand has-[:focus-visible]:border-brand has-[:disabled]:opacity-50 has-[:disabled]:cursor-not-allowed">
        <Icon name="upload" className="mx-auto mb-2 h-7 w-7 text-brand" />
        <span className="block font-bold text-brand-ink">{label}</span>
        <span className="block text-[13px] text-body mt-1">{hint}</span>
        {files.length > 0 && (
          <span className="block text-[13px] font-bold text-brand mt-2">
            {input.multiple ? '+ Chọn thêm file' : 'Chọn lại'}
          </span>
        )}
        <input
          {...input}
          type="file"
          multiple={folder || input.multiple}
          className="sr-only"
          ref={(el) => {
            if (folder) el?.setAttribute('webkitdirectory', '');
          }}
          onChange={(e) => {
            onPick(e.target.files);
            e.target.value = ''; // so a removed file can be picked again
          }}
        />
      </label>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label={`Đã chọn: ${label}`}>
          {folder ? (
            <PickedRow
              name={`${files[0].webkitRelativePath.split('/')[0]} (${files.length} file)`}
              bytes={files.reduce((n, f) => n + f.size, 0)}
              disabled={input.disabled}
              onRemove={() => onRemove(files)}
            />
          ) : (
            files.map((f) => (
              <PickedRow
                key={sameFile(f)}
                name={f.name}
                bytes={f.size}
                disabled={input.disabled}
                onRemove={() => onRemove([f])}
              />
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function PickedRow({
  name,
  bytes,
  disabled,
  onRemove,
}: {
  name: string;
  bytes: number;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-2 rounded-lg bg-brand-soft py-1 pl-3 pr-1 text-[13px] text-brand-ink">
      <span className="min-w-0 flex-1 break-words">{name.normalize('NFC')}</span>
      <span className="shrink-0 text-body">{mb(bytes)}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label={`Bỏ ${name.normalize('NFC')}`}
        className={danger}
      >
        <Icon name="trash" className="h-4 w-4" /> Bỏ
      </button>
    </li>
  );
}

export function ImportUpload() {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>('reading');
  const [picked, setPicked] = useState(NOTHING);
  const [title, setTitle] = useState('');
  const [ai, setAi] = useState<boolean | null>(null); // null until GET /v1/imports answers
  const [books, setBooks] = useState<Schemas['ImportBook'][]>([]);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const { ask, dialog } = useConfirm();

  useEffect(() => {
    browserApi.GET('/v1/imports').then(({ data }) => {
      if (!data) return;
      setAi(data.ai_enabled);
      setBooks(data.books);
    });
  }, []);

  const items = SLOTS[kind].flatMap(([slot, dir]) =>
    picked[slot].map((file) => ({ file, path: dir + pathOf(file) })),
  );
  const files = items.map((i) => i.file);
  const lacking =
    kind === 'book'
      ? ''
      : !picked.exam.length
        ? 'Cô chọn thêm file đề.'
        : kind === 'listening' && !picked.audio.length
          ? 'Cô chọn thêm file audio.'
          : '';
  const uploadable = files.filter(typeOf);
  const skipped = files.length - uploadable.length;
  const total = uploadable.reduce((n, f) => n + f.size, 0);

  function pick(slot: SlotName, list: FileList | null) {
    const chosen = Array.from(list ?? []).filter((f) => !JUNK.test(pathOf(f)));
    if (!chosen.length) return; // dialog cancelled: keep what was picked
    const several = slot === 'exam' || slot === 'key'; // scans may come from several folders: add to them
    const held = several ? picked[slot] : [];
    const known = new Set(held.map(sameFile));
    change(slot, [...held, ...chosen.filter((f) => !known.has(sameFile(f)))]);
  }

  function change(slot: SlotName, next: File[]) {
    setPicked({ ...picked, [slot]: next });
    setMsg('');
    // Follow the files until the teacher types a title of their own.
    if ((slot === 'exam' || slot === 'book') && (!title || title === nameOf(picked[slot])))
      setTitle(nameOf(next));
  }

  const remove = (slot: SlotName) => (gone: File[]) =>
    change(
      slot,
      picked[slot].filter((f) => !gone.includes(f)),
    );

  async function start() {
    setBusy(true);
    setMsg('');
    setSent(0);
    const refs: Schemas['ImportCreate']['files'] = [];
    let done = 0;
    for (const { file: f, path } of items) {
      const type = typeOf(f);
      if (!type) {
        refs.push({ path, key: '', size: f.size });
        continue;
      }
      const { data, error } = await browserApi.POST('/v1/uploads/presign', {
        body: { content_type: type },
      });
      const ok = data && (await putFile(data.upload_url, f, type, (n) => setSent(done + n)));
      if (!data || !ok) {
        setBusy(false);
        return setMsg(
          `Tải "${pathOf(f)}" thất bại${error ? `: ${errorMessage(error)}` : ''}. Bấm "Tải lên" để thử lại.`,
        );
      }
      done += f.size;
      setSent(done);
      refs.push({ path, key: data.key, size: f.size });
    }
    const { data, error } = await browserApi.POST('/v1/imports', {
      body: { title: title.trim(), kind, auto_ai: true, files: refs },
    });
    if (!data) {
      setBusy(false);
      return setMsg(errorMessage(error));
    }
    // Next keeps this page alive behind the book's: leave an empty form to come back to.
    setPicked(NOTHING);
    setTitle('');
    setBusy(false);
    router.push(`/quan-tri/nhap-de/${data.id}`);
  }

  const removeBook = (b: Schemas['ImportBook']) =>
    ask({
      title: 'Xóa mục đã tải lên này?',
      body: (
        <>
          <b className="text-brand-ink">“{b.title}”</b> và các bản nháp chưa đăng sẽ mất, không lấy
          lại được. Đề đã đăng vẫn còn.
        </>
      ),
      action: 'Xóa',
      run: async () => {
        const { error } = await browserApi.DELETE('/v1/imports/{id}', {
          params: { path: { id: b.id } },
        });
        if (error) return errorMessage(error);
        setBooks((list) => list.filter((x) => x.id !== b.id));
      },
    });

  const pct = total ? Math.round((sent / total) * 100) : 0;

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <h1 className="text-[26px] font-extrabold text-brand-ink">Nhập đề từ file</h1>
      <p className="mt-1 text-[14px] text-body max-w-[720px]">
        Chọn loại đề rồi chọn file. AI đọc từng trang và tạo bản nháp; đề không có đáp án thì AI tự
        giải. Cô chỉ cần xem lại những chỗ được đánh dấu trước khi đăng.
      </p>
      {ai === false && (
        <p className="mt-4 text-[14px] text-danger max-w-[720px]" role="alert">
          Chưa cấu hình AI (OPENAI_API_KEY) nên chưa nhập sách được. Nhờ kỹ thuật thêm khóa vào file
          .env của máy chủ rồi tải lại trang này.
        </p>
      )}

      <section className={`${card} mt-6 p-4 md:p-6`}>
        <fieldset disabled={busy}>
          <legend className="font-bold text-brand-ink">Cô muốn nhập gì?</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {KINDS.map((k) => (
              <label
                key={k.id}
                className="block rounded-xl border-2 border-gray-200 p-4 cursor-pointer has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand"
              >
                <input
                  type="radio"
                  name="kind"
                  className="sr-only"
                  checked={kind === k.id}
                  onChange={() => {
                    setKind(k.id);
                    setMsg('');
                  }}
                />
                <span className="block font-bold text-brand-ink">{k.label}</span>
                <span className="block text-[13px] text-body mt-1">{k.hint}</span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-body">
            Dùng được cho sách TOEIC của NXB khác nếu đánh số câu 1–200 như đề thật.
          </p>
        </fieldset>

        {kind === 'book' ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Slot
              label="Chọn thư mục sách"
              hint="Gồm các thư mục Test 1, Test 2…"
              folder
              disabled={busy || !ai}
              files={picked.book.filter((f) => f.webkitRelativePath)}
              onPick={(list) => pick('book', list)}
              onRemove={remove('book')}
            />
            <Slot
              label="Hoặc chọn 1 file .zip / .pdf"
              hint="Cả thư mục sách nén lại, hoặc PDF cả sách"
              accept=".zip,.pdf,application/zip,application/pdf"
              disabled={busy || !ai}
              files={picked.book.filter((f) => !f.webkitRelativePath)}
              onPick={(list) => pick('book', list)}
              onRemove={remove('book')}
            />
          </div>
        ) : (
          <div
            className={`mt-5 grid gap-4 ${kind === 'listening' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
          >
            <Slot
              label="File đề (bắt buộc)"
              hint="PDF hoặc ảnh chụp các trang đề"
              accept={DOCS}
              multiple
              disabled={busy || !ai}
              files={picked.exam}
              onPick={(list) => pick('exam', list)}
              onRemove={remove('exam')}
            />
            {kind === 'listening' && (
              <Slot
                label="File audio (bắt buộc)"
                hint="1 file .mp3, .m4a hoặc .wav của cả phần nghe"
                accept=".mp3,.m4a,.wav"
                disabled={busy || !ai}
                files={picked.audio}
                onPick={(list) => pick('audio', list)}
                onRemove={remove('audio')}
              />
            )}
            <Slot
              label="Đáp án (nếu có)"
              hint="Không có thì AI tự giải, cô duyệt lại"
              accept={DOCS}
              multiple
              disabled={busy || !ai}
              files={picked.key}
              onPick={(list) => pick('key', list)}
              onRemove={remove('key')}
            />
          </div>
        )}

        {files.length > 0 && (
          <div className="mt-5">
            <p className="text-[14px] text-brand-ink">
              <b>{uploadable.length}</b> file sẽ tải lên ({mb(total)})
              {skipped > 0 && (
                <span className="text-body">
                  {' '}
                  · {skipped} file không phải PDF/ảnh/audio/zip sẽ được liệt kê để cô xem
                </span>
              )}
            </p>
            <label className="mt-4 block text-[14px] font-bold text-brand-ink">
              {kind === 'book' ? 'Tên sách' : 'Tên đề'}
              <input
                className={`${field} mt-1 w-full font-normal`}
                value={title}
                maxLength={200}
                disabled={busy}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {busy && (
              <div className="mt-4" aria-live="polite">
                <div
                  className="h-2 rounded-full bg-brand-sky overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-[13px] text-body">
                  Đang tải lên {mb(sent)} / {mb(total)} ({pct}%). Đừng đóng trang này.
                </p>
              </div>
            )}
            {lacking && <p className="mt-4 text-[14px] text-body">{lacking}</p>}
            <button
              type="button"
              onClick={start}
              disabled={busy || !title.trim() || !ai || !!lacking}
              className={`${primary} mt-5 w-full sm:w-auto`}
            >
              <Icon name="upload" />
              {busy ? 'Đang tải lên…' : 'Tải lên'}
            </button>
          </div>
        )}
        {msg && (
          <p className="mt-4 text-[14px] text-danger" role="alert">
            {msg}
          </p>
        )}
      </section>

      {books.length > 0 && (
        <section className={`${card} mt-6 p-4 md:p-6`}>
          <h2 className="text-[18px] font-extrabold text-brand-ink">Sách và đề đã tải lên</h2>
          <ul className="mt-3 space-y-3">
            {books.map((b) => (
              <li
                key={b.id}
                className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 hover:border-brand/40 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-brand-ink wrap-anywhere">{b.title}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-body">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${statusTone(b.status)}`}
                    >
                      {BOOK_STATUS[b.status]}
                    </span>
                    {new Date(b.created_at).toLocaleDateString('vi-VN')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/quan-tri/nhap-de/${b.id}`}
                    aria-label={`Xem ${b.title}`}
                    className={rowBtn}
                  >
                    <Icon name="eye" className="h-4 w-4" /> Xem
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeBook(b)}
                    aria-label={`Xóa ${b.title}`}
                    className={`${danger} ml-auto sm:ml-6`}
                  >
                    <Icon name="trash" className="h-4 w-4" /> Xóa
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialog}
    </main>
  );
}
