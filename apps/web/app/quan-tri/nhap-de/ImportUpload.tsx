'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type Schemas } from '@/lib/api';
import { BOOK_STATUS } from './status';

type ContentType = Schemas['PresignRequest']['content_type'];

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

const pathOf = (f: File) => f.webkitRelativePath || f.name;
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

export function ImportUpload() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [autoGemini, setAutoGemini] = useState(false);
  const [gemini, setGemini] = useState<boolean | null>(null); // null until GET /v1/imports answers
  const [books, setBooks] = useState<Schemas['ImportBook'][]>([]);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    browserApi.GET('/v1/imports').then(({ data }) => {
      if (!data) return;
      setGemini(data.gemini_enabled);
      setBooks(data.books);
    });
  }, []);

  const uploadable = files.filter(typeOf);
  const skipped = files.length - uploadable.length;
  const total = uploadable.reduce((n, f) => n + f.size, 0);

  function pick(list: FileList | null) {
    const picked = Array.from(list ?? []).filter((f) => !JUNK.test(pathOf(f)));
    setFiles(picked);
    setMsg('');
    const first = picked[0];
    if (first && !title) {
      const name = first.webkitRelativePath
        ? first.webkitRelativePath.split('/')[0]
        : first.name.replace(/\.(zip|pdf)$/i, '');
      setTitle(name.normalize('NFC'));
    }
  }

  async function start() {
    setBusy(true);
    setMsg('');
    setSent(0);
    const refs: Schemas['ImportCreate']['files'] = [];
    let done = 0;
    for (const f of files) {
      const type = typeOf(f);
      if (!type) {
        refs.push({ path: pathOf(f), key: '', size: f.size });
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
      refs.push({ path: pathOf(f), key: data.key, size: f.size });
    }
    const { data, error } = await browserApi.POST('/v1/imports', {
      body: { title: title.trim(), auto_gemini: !!gemini && autoGemini, files: refs },
    });
    if (!data) {
      setBusy(false);
      return setMsg(errorMessage(error));
    }
    router.push(`/quan-tri/nhap-de/${data.id}`);
  }

  const pct = total ? Math.round((sent / total) * 100) : 0;

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri" className="text-[14px] text-brand font-bold">
        ← Quản lý đề
      </Link>
      <h1 className="mt-3 text-[26px] font-extrabold text-brand-ink">Nhập sách đề ETS</h1>
      <p className="mt-1 text-[14px] text-body max-w-[720px]">
        Chọn cả thư mục sách (gồm các thư mục Test 1, Test 2…), một file PDF cả sách hoặc một file
        .zip. Gemini xem từng trang, tìm các Test và tạo bản nháp đề 200 câu. Cô chỉ cần xem lại
        những chỗ được đánh dấu.
      </p>
      {gemini === false && (
        <p className="mt-4 text-[14px] text-red-600 max-w-[720px]" role="alert">
          Chưa cấu hình Gemini (GEMINI_API_KEY) nên chưa nhập sách được. Nhờ kỹ thuật thêm khóa vào
          file .env của máy chủ rồi tải lại trang này.
        </p>
      )}

      <section className="mt-6 bg-white rounded-2xl p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block rounded-xl border-2 border-dashed border-brand-sky p-5 text-center cursor-pointer hover:border-brand has-[:disabled]:opacity-50 has-[:disabled]:cursor-not-allowed">
            <span className="block font-bold text-brand-ink">Chọn thư mục sách</span>
            <span className="block text-[13px] text-body mt-1">Ví dụ: “Đề ETS 2023”</span>
            <input
              type="file"
              multiple
              className="sr-only"
              disabled={busy || !gemini}
              ref={(el) => el?.setAttribute('webkitdirectory', '')}
              onChange={(e) => pick(e.target.files)}
            />
          </label>
          <label className="block rounded-xl border-2 border-dashed border-brand-sky p-5 text-center cursor-pointer hover:border-brand has-[:disabled]:opacity-50 has-[:disabled]:cursor-not-allowed">
            <span className="block font-bold text-brand-ink">Hoặc chọn 1 file .zip / .pdf</span>
            <span className="block text-[13px] text-body mt-1">
              Cả thư mục sách nén lại, hoặc PDF cả sách
            </span>
            <input
              type="file"
              accept=".zip,.pdf,application/zip,application/pdf"
              className="sr-only"
              disabled={busy || !gemini}
              onChange={(e) => pick(e.target.files)}
            />
          </label>
        </div>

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
              Tên sách
              <input
                className="mt-1 w-full h-10 rounded-md border border-gray-300 px-3 text-[14px] font-normal bg-white focus:outline-none focus:border-brand"
                value={title}
                maxLength={200}
                disabled={busy}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {gemini && (
              <label className="mt-3 flex items-center gap-2 text-[14px] text-brand-ink">
                <input
                  type="checkbox"
                  checked={autoGemini}
                  disabled={busy}
                  onChange={(e) => setAutoGemini(e.target.checked)}
                />
                Tự nhờ Gemini sửa các chỗ nghi ngờ
              </label>
            )}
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
            <button
              type="button"
              onClick={start}
              disabled={busy || !title.trim() || !gemini}
              className="mt-5 h-11 px-6 rounded-md bg-brand text-white font-bold text-[15px] disabled:opacity-50"
            >
              {busy ? 'Đang tải lên…' : 'Tải lên'}
            </button>
          </div>
        )}
        {msg && (
          <p className="mt-4 text-[14px] text-red-600" role="alert">
            {msg}
          </p>
        )}
      </section>

      {books.length > 0 && (
        <section className="mt-6 bg-white rounded-2xl p-6">
          <h2 className="text-[18px] font-extrabold text-brand-ink">Sách đã tải lên</h2>
          <ul className="mt-3 divide-y divide-gray-100">
            {books.map((b) => (
              <li key={b.id} className="py-3 flex items-center justify-between gap-4">
                <Link href={`/quan-tri/nhap-de/${b.id}`} className="font-bold text-brand">
                  {b.title}
                </Link>
                <span className="text-[13px] text-body shrink-0">
                  {BOOK_STATUS[b.status]} · {new Date(b.created_at).toLocaleDateString('vi-VN')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
