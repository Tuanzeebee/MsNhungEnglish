import type { Schemas } from '@/lib/api';

export const BOOK_STATUS: Record<Schemas['ImportStatus'], string> = {
  queued: 'Đang chờ xem các trang',
  running: 'Gemini đang xem các trang',
  ready: 'Đã tìm các Test',
  failed: 'Lỗi',
};

export const DRAFT_STATUS: Record<Schemas['ImportDraftStatus'], string> = {
  queued: 'Đang chờ',
  running: 'Gemini đang đọc đề',
  ready: 'Sẵn sàng',
  failed: 'Lỗi',
  gemini_queued: 'Chờ Gemini',
  gemini_running: 'Gemini đang sửa',
  published: 'Đã đăng',
};

/** Statuses the worker is still working on: the overview keeps polling while any is present. */
export const BUSY = new Set<string>(['queued', 'running', 'gemini_queued', 'gemini_running']);
