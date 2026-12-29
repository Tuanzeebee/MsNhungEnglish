import Image from 'next/image';
import type { Schemas } from '@/lib/api';
import { Icon, type IconName } from './Icon';
import { Portrait } from './Portrait';

export type ShowcaseItem = Schemas['ShowcaseItem'];

const TINTS = ['bg-tint-mint', 'bg-tint-peach', 'bg-tint-blue', 'bg-tint-cream'];
const tint = (i: number) => TINTS[i % TINTS.length];

const blank = {
  subtitle: '',
  image_url: '',
  note: '',
  achievement: '',
  certificate: '',
  education: '',
  experience: '',
  score: '',
  exam: '',
};

// Shown until the teacher adds real people. Never invent credentials, names or results.
export const SAMPLE_TEACHERS: ShowcaseItem[] = [
  {
    name: 'Cô Nhung',
    subtitle: 'Sáng lập & giáo viên chính',
    achievement: '[Chứng chỉ / điểm số, VD: IELTS 8.0]',
    certificate: '[Chứng chỉ giảng dạy, VD: TESOL]',
    education: '[Trình độ học vấn]',
    experience: '[Số năm kinh nghiệm, đối tượng đã dạy]',
  },
  ...['Giáo viên tiếng Anh giao tiếp', 'Giáo viên luyện thi'].map((subtitle) => ({
    name: '[Tên giáo viên]',
    subtitle,
    achievement: '[Thành tích]',
    certificate: '[Chứng chỉ]',
    education: '[Học vấn]',
    experience: '[Kinh nghiệm]',
  })),
].map((t, i) => ({ ...blank, ...t, id: -1 - i, kind: 'teacher' }));

export const SAMPLE_STUDENTS: ShowcaseItem[] = Array.from({ length: 9 }, (_, i) => ({
  ...blank,
  id: -1 - i,
  kind: 'student',
  name: '[Tên học viên]',
  subtitle: '[Trường / nghề nghiệp]',
  score: '---',
  exam: 'TOEIC IELTS',
}));

export function ProgramCard({ item, index }: { item: ShowcaseItem; index: number }) {
  return (
    <article>
      <div className={`relative h-[140px] rounded-md ${tint(index)} overflow-hidden`}>
        {item.image_url && (
          <Image
            src={item.image_url}
            alt={item.name}
            fill
            unoptimized={!item.image_url.startsWith('https://images.unsplash.com/')}
            sizes="(min-width: 1024px) 270px, 50vw"
            className="object-cover hover:scale-105 transition duration-500"
          />
        )}
      </div>
      <h3 className="mt-4 text-[18px] font-semibold text-brand-ink wrap-anywhere">{item.name}</h3>
      <p className="mt-1.5 text-[15px] font-semibold text-brand-ink leading-6 wrap-anywhere">
        {item.subtitle}
      </p>
      <p className="mt-2 text-[13px] text-body wrap-anywhere">{item.note}</p>
    </article>
  );
}

export function TeacherCard({ item, index }: { item: ShowcaseItem; index: number }) {
  const rows: [IconName, string, string, boolean][] = [
    ['award', 'Thành tích', item.achievement, true],
    ['cert', 'Chứng chỉ', item.certificate, true],
    ['cap', 'Trình độ học vấn', item.education, false],
    ['briefcase', 'Kinh nghiệm giảng dạy', item.experience, false],
  ];
  return (
    <article>
      <Portrait bg={tint(index)} src={item.image_url} alt={item.name} hint={item.id < 0} />
      <h3 className="mt-3 text-[20px] font-bold text-brand-ink wrap-anywhere">{item.name}</h3>
      <p className="text-[15px] font-semibold text-brand-ink wrap-anywhere">{item.subtitle}</p>
      <div className="mt-3 space-y-2.5">
        {rows
          .filter(([, , value]) => value)
          .map(([icon, title, value, italic]) => (
            <div key={title} className="flex gap-2.5">
              <span className="shrink-0 text-brand-ink mt-0.5">
                <Icon name={icon} className="w-[18px] h-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-brand-ink">{title}</p>
                <p
                  className={`text-[13px] whitespace-pre-line wrap-anywhere ${italic ? 'italic font-semibold text-brand-ink' : 'text-body'}`}
                >
                  {value}
                </p>
              </div>
            </div>
          ))}
      </div>
    </article>
  );
}

export function StudentCard({ item, index }: { item: ShowcaseItem; index: number }) {
  return (
    <article>
      <Portrait bg={tint(index)} src={item.image_url} alt={item.name} hint={item.id < 0} />
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-brand-ink wrap-anywhere">{item.name}</p>
          <p className="text-[14px] text-body wrap-anywhere">{item.subtitle}</p>
        </div>
        <div className="flex max-w-[60%] items-center gap-1.5">
          <span className="text-[36px] font-extrabold text-brand leading-none wrap-anywhere">
            {item.score}
          </span>
          <span className="max-w-14 text-[12px] font-bold text-body leading-tight">
            {item.exam}
          </span>
        </div>
      </div>
    </article>
  );
}
