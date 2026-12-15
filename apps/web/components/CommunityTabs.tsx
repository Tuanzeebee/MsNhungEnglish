'use client';

import { useState } from 'react';
import { Icon } from './Icon';

const TABS = {
  hv: {
    label: 'Dành cho học viên',
    items: [
      'Lộ trình học rõ ràng, biết mình cần học gì mỗi tuần',
      'Luyện đề online không giới hạn, có giải thích từng câu',
      'Bộ từ vựng theo chủ đề, ôn tập mỗi ngày chỉ 10 phút',
      'Hỏi bài trực tiếp cô Nhung qua nhóm lớp',
      'Ưu đãi riêng khi đăng ký khóa học online sắp mở',
    ],
  },
  ph: {
    label: 'Dành cho phụ huynh',
    items: [
      'Theo dõi kết quả làm bài của con theo từng tuần',
      'Báo cáo tiến bộ định kỳ từ giáo viên',
      'Lớp nhỏ, cô nắm được điểm mạnh yếu của từng bé',
      'Học thử và kiểm tra trình độ miễn phí',
    ],
  },
} as const;

export function CommunityTabs() {
  const [tab, setTab] = useState<keyof typeof TABS>('hv');
  return (
    <>
      <div className="mt-8 flex flex-wrap gap-3" role="tablist">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`px-5 py-2.5 rounded-lg border text-[14px] font-bold ${tab === k ? 'border-brand bg-brand-soft text-brand-ink' : 'border-gray-200 text-brand-ink hover:border-brand'}`}
          >
            {TABS[k].label}
          </button>
        ))}
      </div>
      <ul className="mt-6 space-y-4">
        {TABS[tab].items.map((t) => (
          <li
            key={t}
            className="flex gap-2.5 text-[17px] font-semibold text-brand-ink leading-snug"
          >
            <Icon name="checkCircle" className="w-4 h-4 mt-1 shrink-0" strokeWidth={2} />
            {t}
          </li>
        ))}
      </ul>
    </>
  );
}
