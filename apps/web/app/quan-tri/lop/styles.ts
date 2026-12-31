/** The in-class check of words from–to of the word bank `deck`. */
export const checkUrl = (
  id: number,
  deck: number,
  from: number,
  to: number,
  kind: 'normal' | 'makeup',
) => `/quan-tri/lop/${id}/kiem-tra?kho=${deck}&from=${from}&to=${to}&kind=${kind}`;
