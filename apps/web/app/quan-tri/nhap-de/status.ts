import type { Schemas } from '@/lib/api';

export const BOOK_STATUS: Record<Schemas['ImportStatus'], string> = {
  queued: 'Đang chờ xem các trang',
  running: 'AI đang xem các trang',
  ready: 'Đã tìm các Test',
  failed: 'Lỗi',
};

export const DRAFT_STATUS: Record<Schemas['ImportDraftStatus'], string> = {
  queued: 'Đang chờ',
  running: 'AI đang đọc đề',
  ready: 'Sẵn sàng',
  failed: 'Lỗi',
  ai_queued: 'Chờ AI',
  ai_running: 'AI đang sửa',
  published: 'Đã đăng',
};

/** Statuses the worker is still working on: the overview keeps polling while any is present. */
export const BUSY = new Set<string>(['queued', 'running', 'ai_queued', 'ai_running']);

/** Pill colours of a book's or a draft's status. */
export const statusTone = (status: string): string =>
  status === 'failed'
    ? 'bg-danger/10 text-danger'
    : BUSY.has(status)
      ? 'bg-tint-cream text-tint-cream-ink'
      : 'bg-tint-mint text-green-800';
