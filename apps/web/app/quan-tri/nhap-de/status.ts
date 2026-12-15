import type { Schemas } from '@/lib/api';

export const BOOK_STATUS: Record<Schemas['ImportStatus'], string> = {
  queued: 'Đang chờ phân loại',
  running: 'Đang phân loại file',
  ready: 'Đã phân loại',
  failed: 'Lỗi',
};

export const DRAFT_STATUS: Record<Schemas['ImportDraftStatus'], string> = {
  queued: 'Đang chờ',
  running: 'Đang đọc chữ',
  ready: 'Sẵn sàng',
  failed: 'Lỗi',
  gemini_queued: 'Chờ Gemini',
  gemini_running: 'Gemini đang sửa',
  published: 'Đã đăng',
};

/** Statuses the worker is still working on: the overview keeps polling while any is present. */
export const BUSY = new Set<string>(['queued', 'running', 'gemini_queued', 'gemini_running']);
