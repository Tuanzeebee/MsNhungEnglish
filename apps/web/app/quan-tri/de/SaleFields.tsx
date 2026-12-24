'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { uploadFile } from '@/lib/upload-image';
import { area, card, danger, outline } from '../ui';
import { input, type ExamInput } from './form';

const DEFAULT_PRICE = 50000;
const MAX_PDF = 50 * 1024 * 1024;

/** Free or for sale: price, the text in the shop, and the PDF buyers download. */
export function SaleFields({
  form,
  wasFree,
  onChange,
}: {
  form: ExamInput;
  wasFree: boolean; // saved before as a free exam
  onChange: (patch: Partial<ExamInput>) => void;
}) {
  const [status, setStatus] = useState('');
  const selling = form.price_vnd > 0;

  async function upload(file: File) {
    if (file.type !== 'application/pdf') return setStatus('Cô chọn giúp file PDF nhé.');
    if (file.size > MAX_PDF) return setStatus('File PDF tối đa 50 MB.');
    setStatus('Đang tải lên…');
    try {
      onChange({ pdf_url: await uploadFile(file, true) });
      setStatus('Đã tải lên. Bấm Lưu để hoàn tất.');
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  return (
    <section className={`${card} mt-5 p-4 md:p-6`}>
      <h2 className="text-[18px] font-extrabold text-brand-ink">Bán đề</h2>
      <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 text-[14px] font-semibold text-brand-ink hover:border-brand/50 has-[:checked]:border-brand/40 has-[:checked]:bg-brand-soft">
        <input
          type="checkbox"
          checked={selling}
          onChange={(e) => onChange({ price_vnd: e.target.checked ? DEFAULT_PRICE : 0 })}
          className="h-5 w-5 shrink-0 accent-brand"
        />
        Bán đề này ở trang “Đề chọn lọc”. Bỏ chọn để đề miễn phí.
      </label>
      {selling && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {wasFree && (
            <p className="sm:col-span-2 rounded-lg bg-tint-cream px-4 py-3 text-[14px] text-tint-cream-ink">
              Đề từng để miễn phí: ai đã lưu link audio hoặc ảnh cũ vẫn mở được. Nên bán đề mới chưa
              đăng bao giờ.
            </p>
          )}
          <label className="block">
            <span className="text-[13px] font-bold text-brand-ink">Giá bán (đồng) *</span>
            <input
              type="number"
              min={10000}
              step={1000}
              value={form.price_vnd}
              // Clearing the box must not turn the exam into a free one: 1 fails the server's check.
              onChange={(e) => onChange({ price_vnd: Math.max(1, Number(e.target.value)) })}
              className={input}
            />
            <span className="mt-1 block text-[12px] text-body">Từ 10.000đ.</span>
          </label>
          <div>
            <span className="text-[13px] font-bold text-brand-ink">File PDF cho người mua</span>
            <div className="mt-1 flex flex-wrap gap-2">
              <label className={`${outline} cursor-pointer has-[:focus-visible]:outline-2`}>
                <Icon name="upload" /> {form.pdf_url ? 'Đổi file' : 'Tải PDF lên'}
                <input
                  type="file"
                  accept="application/pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) upload(file);
                  }}
                />
              </label>
              {form.pdf_url && (
                <button
                  type="button"
                  onClick={() => {
                    onChange({ pdf_url: null });
                    setStatus('Đã bỏ file. Bấm Lưu để hoàn tất.');
                  }}
                  className={danger}
                >
                  <Icon name="trash" className="h-4 w-4" /> Bỏ file
                </button>
              )}
            </div>
            <p role="status" className="mt-1 text-[12px] text-body">
              {status || (form.pdf_url ? 'Đã có file PDF.' : 'Chưa có file, tối đa 50 MB.')}
            </p>
          </div>
          <label className="block sm:col-span-2">
            <span className="text-[13px] font-bold text-brand-ink">Mô tả ngắn ở cửa hàng</span>
            <textarea
              value={form.sale_blurb ?? ''}
              onChange={(e) => onChange({ sale_blurb: e.target.value })}
              maxLength={500}
              rows={3}
              className={`${area} mt-1`}
              placeholder="Đề gồm những phần nào, hợp với ai. Không hứa điểm số hay trúng đề."
            />
          </label>
        </div>
      )}
    </section>
  );
}
