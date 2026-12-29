import type { Schemas } from './api';

export type Order = Schemas['Order'];
export type ShopExam = Schemas['ShopExam'];

/** 1250000 → "1.250.000đ" */
export const vnd = (n: number): string => `${String(n).replace(/\B(?=(\d{3})+$)/g, '.')}đ`;

export function orderState(o: Pick<Order, 'status' | 'expired'>): { label: string; cls: string } {
  if (o.status === 'paid') return { label: 'Đã thanh toán', cls: 'bg-tint-mint text-green-800' };
  if (o.status === 'refunded') return { label: 'Đã hoàn tiền', cls: 'bg-gray-100 text-body' };
  return o.expired
    ? { label: 'Hết hạn chờ', cls: 'bg-gray-100 text-body' }
    : { label: 'Chờ thanh toán', cls: 'bg-tint-peach text-brand-ink' };
}

/** "[...]" in lib/site.ts means the center has not given the real value yet. */
export const isSet = (value: string): boolean => !value.startsWith('[');
