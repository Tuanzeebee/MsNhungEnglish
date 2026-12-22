export const field =
  'h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';
export const primary =
  'h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark disabled:opacity-50';

/** The in-class check of words from–to. */
export const checkUrl = (id: number, from: number, to: number, kind: 'normal' | 'makeup') =>
  `/quan-tri/lop/${id}/kiem-tra?from=${from}&to=${to}&kind=${kind}`;
