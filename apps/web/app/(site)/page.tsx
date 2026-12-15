import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { CommunityTabs } from '@/components/CommunityTabs';
import { ExamCard } from '@/components/ExamCard';
import { Icon, type IconName } from '@/components/Icon';
import { LeadForm } from '@/components/LeadForm';
import { Portrait } from '@/components/Portrait';
import { SectionTitle } from '@/components/SectionTitle';
import { VocabSetCard } from '@/components/VocabSetCard';
import { getExams, getVocabSets } from '@/lib/data';
import { IMG, type ImageKey } from '@/lib/images';

const COURSES: { t: string; d: string; m: string[]; bg: string; img: ImageKey }[] = [
  {
    t: 'TIẾNG ANH GIAO TIẾP',
    d: 'Phản xạ nói tự nhiên cho người đi làm và sinh viên',
    m: ['Lớp nhỏ', 'Luyện nói 1-1'],
    bg: 'bg-tint-cream',
    img: 'womanHeadphones',
  },
  {
    t: 'LUYỆN THI TOEIC',
    d: 'Lộ trình từ 0 đến 650+ cho sinh viên ra trường',
    m: ['Đề sát thực tế', 'Chấm điểm tự động'],
    bg: 'bg-tint-peach',
    img: 'manDenim',
  },
  {
    t: 'LUYỆN THI IELTS',
    d: 'Nền tảng 4 kỹ năng, chữa Writing & Speaking chi tiết',
    m: ['Band 5.0 - 6.5+'],
    bg: 'bg-tint-blue',
    img: 'girlWriting',
  },
  {
    t: 'TIẾNG ANH THIẾU NHI',
    d: 'Học qua trò chơi, xây phát âm chuẩn từ nhỏ',
    m: ['6 - 12 tuổi', 'Báo cáo cho phụ huynh'],
    bg: 'bg-tint-mint',
    img: 'kidSmile',
  },
];

// Placeholders: fill in real teacher info (with consent) before launch. Never invent credentials.
const TEACHERS = [
  {
    n: 'Cô Nhung',
    r: 'Sáng lập & giáo viên chính',
    a: '[Chứng chỉ / điểm số, VD: IELTS 8.0]',
    c: '[Chứng chỉ giảng dạy, VD: TESOL]',
    e: '[Trình độ học vấn]',
    x: '[Số năm kinh nghiệm, đối tượng đã dạy]',
    bg: 'bg-tint-mint',
  },
  {
    n: '[Tên giáo viên]',
    r: 'Giáo viên tiếng Anh giao tiếp',
    a: '[Thành tích]',
    c: '[Chứng chỉ]',
    e: '[Học vấn]',
    x: '[Kinh nghiệm]',
    bg: 'bg-gray-100',
  },
  {
    n: '[Tên giáo viên]',
    r: 'Giáo viên luyện thi',
    a: '[Thành tích]',
    c: '[Chứng chỉ]',
    e: '[Học vấn]',
    x: '[Kinh nghiệm]',
    bg: 'bg-tint-blue',
  },
];

// Only publish REAL results of students who agreed to show their name and photo.
const STUDENT_TINTS = [
  'bg-tint-mint',
  'bg-tint-peach',
  'bg-tint-mint',
  'bg-tint-blue',
  'bg-tint-peach',
  'bg-tint-blue',
];

const STEPS: { title: string; sub: string; icon: IconName }[] = [
  { title: 'Kiểm tra trình độ miễn phí', sub: 'Biết chính xác mình đang ở đâu', icon: 'doc' },
  { title: 'Học từ vựng mỗi ngày', sub: 'Flashcard theo chủ đề, ôn lại thông minh', icon: 'cards' },
  {
    title: 'Luyện đề có chấm điểm',
    sub: 'Làm đề cô Nhung soạn, xem giải thích từng câu',
    icon: 'target',
  },
];

function Dots({ className }: { className: string }) {
  return (
    <div className={`absolute grid grid-cols-4 gap-1.5 opacity-60 ${className}`} aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="w-1.5 h-1.5 bg-white rounded-full" />
      ))}
    </div>
  );
}

function Photo({
  k,
  alt = '',
  className,
  sizes,
}: {
  k: ImageKey;
  alt?: string;
  className: string;
  sizes: string;
}) {
  return (
    <Image src={IMG[k]} alt={alt} fill sizes={sizes} className={`object-cover ${className}`} />
  );
}

async function ExamGrid() {
  const exams = await getExams();
  if (!exams.length) return <p className="mt-10 text-center text-body">Chưa có đề thi nào.</p>;
  return (
    <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {exams.slice(0, 4).map((e) => (
        <ExamCard key={e.id} exam={e} />
      ))}
    </div>
  );
}

async function LeadFormWithExams() {
  return <LeadForm exams={await getExams()} />;
}

async function VocabGrid() {
  const sets = await getVocabSets();
  return (
    <div className="mt-10 grid sm:grid-cols-3 gap-6">
      {sets.map((s) => (
        <VocabSetCard key={s.id} set={s} />
      ))}
    </div>
  );
}

const gridFallback = <div className="mt-10 h-[340px] rounded-lg bg-white/60 animate-pulse" />;

export default function HomePage() {
  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-hero-from via-brand-hero-via to-brand">
        <Dots className="left-6 top-6" />
        <Dots className="right-8 bottom-8" />
        <svg
          className="absolute -left-20 top-10 w-[520px] opacity-20"
          viewBox="0 0 400 200"
          fill="none"
          aria-hidden="true"
        >
          <path d="M0 150C80 40 160 200 240 90S380 20 400 60" stroke="#fff" strokeWidth="2" />
          <path d="M0 170C90 60 170 220 250 110S390 40 400 80" stroke="#fff" strokeWidth="1.5" />
        </svg>
        <span className="absolute right-[7%] top-10 w-6 h-6 rounded-full border-2 border-white/60" />
        <span className="absolute left-[12%] bottom-14 w-8 h-8 rounded-full border-[3px] border-amber-300/90" />
        <span className="absolute right-[46%] top-10 w-5 h-5 rounded-full border-[3px] border-amber-300/90" />

        <div className="relative mx-auto max-w-site px-4 py-12 lg:py-14 grid lg:grid-cols-2 gap-10 items-center">
          <div className="order-2 lg:order-1 flex flex-col items-center">
            <div className="relative w-full max-w-[470px] h-[330px] sm:h-[360px]">
              <div className="absolute left-[6%] top-0 w-[64%] h-[86%] rounded-[28px] overflow-hidden border-[5px] border-white/90 shadow-2xl rotate-[-3deg]">
                <Photo k="womanHeadphones" alt="Học viên học online" sizes="300px" className="" />
              </div>
              <div className="absolute right-0 bottom-6 w-[46%] h-[58%] rounded-[24px] overflow-hidden border-[5px] border-white shadow-2xl rotate-[3deg]">
                <Photo k="kidSmile" alt="Học viên nhỏ tuổi" sizes="220px" className="" />
              </div>
              <div className="absolute left-0 bottom-2 bg-white rounded-xl shadow-lg px-3 py-2 flex items-center gap-2">
                <span className="w-9 h-9 rounded-full bg-green-100 text-green-600 grid place-items-center">
                  <Icon name="check" strokeWidth={2.2} />
                </span>
                <span className="leading-tight">
                  <b className="block text-[13px] text-brand-ink">Chấm điểm tự động</b>
                  <span className="text-[11px] text-body">Có giải thích từng câu</span>
                </span>
              </div>
            </div>
            <a
              href="#khoa-hoc"
              className="mt-4 relative z-10 inline-flex items-center gap-3 bg-white rounded-xl shadow-lg px-5 py-3 text-brand font-extrabold text-[15px] sm:text-[17px] uppercase hover:scale-[1.02] transition"
            >
              Tham khảo lộ trình học tại đây
              <span className="w-7 h-7 rounded-full bg-brand text-white grid place-items-center">
                <Icon name="chevronRight" className="w-4 h-4" strokeWidth={2.5} />
              </span>
            </a>
          </div>

          <div className="order-1 lg:order-2 text-white">
            {/* ĐỔI SLOGAN tại đây */}
            <h1 className="flex items-end gap-3">
              <span className="text-[84px] sm:text-[110px] font-black leading-[0.82] drop-shadow">
                3
              </span>
              <span className="text-3xl sm:text-[44px] font-black leading-[1.02] uppercase drop-shadow">
                Tháng
                <br />
                lấy lại gốc
              </span>
            </h1>
            <div className="mt-4 inline-flex items-center gap-2 bg-brand-deep border border-white/50 rounded-full px-5 py-1.5 text-[15px] sm:text-lg font-extrabold uppercase">
              Chinh phục tiếng Anh cùng Ms.Nhung
            </div>
            <div className="mt-6 bg-white rounded-2xl p-5 text-brand-ink shadow-xl max-w-[470px]">
              <p className="text-center font-extrabold text-brand text-lg tracking-wide">
                LỘ TRÌNH 3 BƯỚC
              </p>
              <ol className="mt-4 space-y-4">
                {STEPS.map((s, i) => (
                  <li key={s.title} className="flex gap-3 items-start">
                    <span className="w-5 h-5 shrink-0 rounded-full bg-brand text-white text-[11px] font-bold grid place-items-center mt-1">
                      {i + 1}
                    </span>
                    <span className="w-10 h-10 shrink-0 rounded-lg bg-brand-sky text-brand grid place-items-center">
                      <Icon name={s.icon} strokeWidth={1.8} />
                    </span>
                    <span>
                      <b className="text-brand">{s.title}</b>
                      <br />
                      <span className="text-[13px] text-body">{s.sub}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* GIỚI THIỆU */}
      <section id="gioi-thieu" className="bg-white px-4 py-12 md:py-20">
        <div className="mx-auto max-w-site grid lg:grid-cols-2 gap-10 items-center">
          <div className="relative h-[320px] sm:h-[350px]">
            <div className="absolute left-0 top-0 w-[47%] h-[46%] rounded-xl overflow-hidden shadow-md bg-brand-sky">
              <Photo k="girlWriting" sizes="260px" className="" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-brand-ink/85 to-transparent p-3 pt-8">
                <p className="text-white text-[12px] font-bold leading-tight">
                  Lộ trình cá nhân hóa
                  <br />
                  <span className="font-semibold text-white/80">theo mục tiêu từng học viên</span>
                </p>
              </div>
            </div>
            {/* Illustration of the result screen (not real data) */}
            <div
              className="absolute left-[8%] bottom-0 w-[40%] h-[48%] rounded-xl bg-white shadow-md border border-gray-100 p-3"
              aria-hidden="true"
            >
              <p className="text-[11px] font-bold text-brand-ink">Kết quả luyện đề</p>
              <div className="mt-2 grid grid-cols-5 gap-1">
                {['g', 'g', 'r', 'g', 'g', 'g', 'x', 'g', 'r', 'g'].map((c, i) => (
                  <span
                    key={i}
                    className={`h-4 rounded ${c === 'g' ? 'bg-green-400/80' : c === 'r' ? 'bg-red-400/80' : 'bg-gray-200'}`}
                  />
                ))}
              </div>
              <div className="mt-3 flex items-end justify-between">
                <span className="text-brand font-black text-[28px] leading-none">8/10</span>
                <span className="text-[10px] text-body text-right leading-tight">
                  Xem giải thích
                  <br />
                  từng câu ›
                </span>
              </div>
            </div>
            <div
              className="absolute left-[48%] top-[32%] flex flex-col gap-3 text-brand"
              aria-hidden="true"
            >
              <svg className="w-8 h-4" viewBox="0 0 32 16" fill="currentColor">
                <path d="M0 2l8 6-8 6zM12 2l8 6-8 6zM24 2l8 6-8 6z" />
              </svg>
              <svg className="w-6 h-4 ml-2" viewBox="0 0 24 16" fill="currentColor">
                <path d="M0 2l8 6-8 6zM12 2l8 6-8 6z" />
              </svg>
              <svg className="w-8 h-4" viewBox="0 0 32 16" fill="currentColor">
                <path d="M0 2l8 6-8 6zM12 2l8 6-8 6zM24 2l8 6-8 6z" />
              </svg>
            </div>
            <div className="absolute right-0 top-[12%] w-[44%] h-[74%] rounded-xl overflow-hidden shadow-md">
              {/* THAY ẢNH: ảnh lớp học thật của trung tâm */}
              <Photo k="teacherKids" alt="Lớp học" sizes="260px" className="" />
              <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-white/95 to-white/0 p-3 pb-8 text-center">
                <p className="text-[12px] font-extrabold text-brand-ink">Giáo viên tận tâm</p>
                <p className="text-[10px] font-semibold text-brand">
                  Lớp nhỏ · kèm sát từng học viên
                </p>
              </div>
            </div>
          </div>
          <div>
            <h2 className="text-[30px] sm:text-[38px] font-extrabold leading-tight text-brand-ink">
              <span className="title-spark">Ms.Nhung English</span>
              <br />
              Học vững nền, thi tự tin
            </h2>
            <p className="mt-5 text-[15px] leading-7 text-body">
              Ms.Nhung English là trung tâm tiếng Anh do cô Nhung trực tiếp xây dựng và giảng dạy.
              Học viên được kiểm tra trình độ đầu vào, học từ vựng theo chủ đề mỗi ngày và luyện đề
              có chấm điểm tự động, xem giải thích chi tiết từng câu. Trong thời gian tới, các khóa
              học online sẽ được mở bán ngay trên website để học viên học mọi lúc, mọi nơi.
            </p>
            <a
              href="#kiem-tra"
              className="mt-7 inline-flex h-11 px-6 items-center rounded-md bg-brand text-white font-bold hover:bg-brand-dark"
            >
              Tìm hiểu thêm
            </a>
          </div>
        </div>
      </section>

      {/* CHƯƠNG TRÌNH HỌC */}
      <section id="khoa-hoc" className="bg-brand-soft px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site">
          <SectionTitle>Chương trình học</SectionTitle>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {COURSES.map((c) => (
              <article key={c.t}>
                <div className={`relative h-[140px] rounded-md ${c.bg} overflow-hidden`}>
                  <Photo
                    k={c.img}
                    alt={c.t}
                    sizes="(min-width: 1024px) 270px, 50vw"
                    className="hover:scale-105 transition duration-500"
                  />
                </div>
                <h3 className="mt-4 text-[18px] font-semibold text-brand-ink">{c.t}</h3>
                <p className="mt-1.5 text-[14px] font-semibold text-brand-ink leading-6">{c.d}</p>
                <p className="mt-2 text-[12px] text-body">{c.m.join('  •  ')}</p>
                <a
                  href="#kiem-tra"
                  className="mt-1.5 inline-flex items-center gap-1 text-[14px] font-bold text-brand"
                >
                  Xem chi tiết{' '}
                  <Icon name="chevronRight" className="w-3.5 h-3.5" strokeWidth={2.5} />
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* CỘNG ĐỒNG */}
      <section className="bg-white px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site">
          <SectionTitle>Cộng đồng Ms.Nhung English</SectionTitle>
          <div className="grid lg:grid-cols-2 gap-10 items-start">
            <div>
              <CommunityTabs />
              <a
                href="#"
                className="mt-8 inline-flex h-11 px-6 items-center rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark"
              >
                Tham gia nhóm Zalo
              </a>
            </div>
            <div className="mt-6 lg:mt-24 grid grid-cols-2 gap-5 w-full max-w-[400px] mx-auto lg:mx-0 lg:ml-auto">
              {(
                [
                  ['manLaptop', 'rounded-[12px]'],
                  ['womanLaptop', 'rounded-[12px_70px_70px_12px]'],
                  ['kidsCraft', 'rounded-[70px_12px_12px_70px]'],
                  ['manHeadphones', 'rounded-[12px]'],
                ] as [ImageKey, string][]
              ).map(([k, r]) => (
                <div key={k} className={`relative h-[130px] overflow-hidden ${r}`}>
                  <Photo k={k} sizes="200px" className="" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* PHÒNG THI THỬ */}
      <section className="bg-brand-soft px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site">
          <SectionTitle>Phòng thi thử miễn phí</SectionTitle>
          <p className="mt-3 text-center text-lg sm:text-xl font-semibold text-brand-ink">
            Làm đề, chấm điểm ngay và xem giải thích <span className="squiggle">từng câu</span>
          </p>
          <Suspense fallback={gridFallback}>
            <ExamGrid />
          </Suspense>
          <div className="mt-8 text-center">
            <Link
              href="/phong-thi"
              className="inline-flex h-10 px-4 items-center rounded-md bg-brand text-white font-semibold text-[14px] hover:bg-brand-dark"
            >
              Xem tất cả
            </Link>
          </div>
        </div>
      </section>

      {/* KIỂM TRA TRÌNH ĐỘ */}
      <section id="kiem-tra" className="bg-white px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site rounded-2xl overflow-hidden bg-gray-100 grid lg:grid-cols-[1.2fr_1fr]">
          <div className="p-6 sm:p-12">
            <h2 className="text-[28px] sm:text-[36px] font-extrabold leading-tight text-brand-ink">
              Kiểm tra trình độ <span className="text-brand-accent">miễn phí</span>
              <br />
              cùng cô Nhung
            </h2>
            <Suspense
              fallback={
                <div className="mt-7 h-[380px] max-w-[400px] rounded-md bg-white/60 animate-pulse" />
              }
            >
              <LeadFormWithExams />
            </Suspense>
          </div>
          <div className="hidden lg:grid grid-cols-[1.1fr_1fr] grid-rows-2 gap-3 py-3 pr-3 relative">
            {/* THAY ẢNH học viên */}
            <div className="row-span-2 rounded-2xl overflow-hidden relative">
              <Photo k="classroom" sizes="300px" className="opacity-60" />
              <div className="absolute inset-0 bg-gradient-to-r from-gray-100 via-gray-100/40 to-transparent" />
            </div>
            <div className="relative rounded-2xl overflow-hidden">
              <Photo k="womanHeadphones" sizes="250px" className="" />
            </div>
            <div className="relative rounded-2xl overflow-hidden">
              <Photo k="kidTablet" sizes="250px" className="" />
            </div>
          </div>
        </div>
      </section>

      {/* GIÁO VIÊN */}
      <section id="giao-vien" className="bg-white px-4 pb-16 md:pb-20">
        <div className="mx-auto max-w-site">
          <SectionTitle>Đội ngũ giáo viên</SectionTitle>
          <div className="mt-10 grid md:grid-cols-3 gap-6">
            {TEACHERS.map((t, i) => (
              <article key={i}>
                <Portrait bg={t.bg} />
                <h3 className="mt-3 text-[20px] font-bold text-brand-ink">{t.n}</h3>
                <p className="text-[14px] font-semibold text-brand-ink">{t.r}</p>
                <div className="mt-3 space-y-2.5">
                  {(
                    [
                      ['award', 'Thành tích', t.a, true],
                      ['cert', 'Chứng chỉ', t.c, true],
                      ['cap', 'Trình độ học vấn', t.e, false],
                      ['briefcase', 'Kinh nghiệm giảng dạy', t.x, false],
                    ] as [IconName, string, string, boolean][]
                  ).map(([icon, title, val, italic]) => (
                    <div key={title} className="flex gap-2.5">
                      <span className="shrink-0 text-brand-ink mt-0.5">
                        <Icon name={icon} className="w-[18px] h-[18px]" />
                      </span>
                      <div>
                        <p className="text-[14px] font-bold text-brand-ink">{title}</p>
                        <p
                          className={`text-[12px] ${italic ? 'italic font-semibold text-brand-ink' : 'text-body'}`}
                        >
                          {val}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* THÀNH TÍCH HỌC VIÊN: placeholders until real, consented results exist */}
      <section className="bg-brand-soft px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site">
          <SectionTitle>Thành tích học viên</SectionTitle>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-8">
            {STUDENT_TINTS.map((bg, i) => (
              <article key={i}>
                <Portrait bg={bg} />
                <div className="mt-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[15px] font-bold text-brand-ink">[Tên học viên]</p>
                    <p className="text-[13px] text-body">[Trường / nghề nghiệp]</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[36px] font-extrabold text-brand leading-none">---</span>
                    <span className="text-[10px] text-gray-400 leading-tight">
                      TOEIC
                      <br />
                      IELTS
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* HỌC TỪ VỰNG */}
      <section className="bg-white px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site">
          <SectionTitle>Học từ vựng mỗi ngày</SectionTitle>
          <p className="mt-3 text-center text-lg font-semibold text-brand-ink">
            Flashcard theo chủ đề, có phiên âm, ví dụ và phát âm chuẩn
          </p>
          <Suspense
            fallback={<div className="mt-10 h-[110px] rounded-xl bg-gray-50 animate-pulse" />}
          >
            <VocabGrid />
          </Suspense>
        </div>
      </section>
    </>
  );
}
