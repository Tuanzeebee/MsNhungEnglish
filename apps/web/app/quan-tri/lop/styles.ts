/** The in-class check of words from–to. */
export const checkUrl = (id: number, from: number, to: number, kind: 'normal' | 'makeup') =>
  `/quan-tri/lop/${id}/kiem-tra?from=${from}&to=${to}&kind=${kind}`;
