import type { IconName } from '@/components/Icon';
import type { Schemas } from '@/lib/api';

type Progress = Schemas['Progress'];
export type Goal = Progress['tasks'][number] | Progress['badges'][number];

export const done = (g: { value: number; goal: number }) => g.value >= g.goal;

export const TASKS: Record<
  Progress['tasks'][number]['id'],
  { name: string; unit: string; icon: IconName; art: string; href: string }
> = {
  words: { name: 'Thuộc 5 từ mới', unit: 'từ', icon: 'layers', art: 'cards', href: '/tu-vung' },
  exam: {
    name: 'Nộp 1 bài luyện đề',
    unit: 'bài',
    icon: 'notebook',
    art: 'pencil',
    href: '/phong-thi',
  },
  streak: {
    name: 'Giữ chuỗi ngày học',
    unit: 'ngày',
    icon: 'flame',
    art: 'fire',
    href: '/tu-vung',
  },
};

export const BADGES: Record<
  Progress['badges'][number]['id'],
  { name: string; how: string; unit: string; icon: IconName }
> = {
  first_exam: { name: 'Bài đầu tiên', how: 'Nộp một bài luyện đề', unit: 'bài', icon: 'flag' },
  words_50: { name: '50 từ vựng', how: 'Thuộc 50 từ', unit: 'từ', icon: 'layers' },
  streak_7: { name: '7 ngày liền', how: 'Học 7 ngày liên tiếp', unit: 'ngày', icon: 'flame' },
  exams_10: { name: '10 đề khác nhau', how: 'Nộp 10 đề khác nhau', unit: 'đề', icon: 'mountain' },
};
