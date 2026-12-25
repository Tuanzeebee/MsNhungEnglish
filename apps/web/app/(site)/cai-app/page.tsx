import type { Metadata } from 'next';
import { SectionTitle } from '@/components/SectionTitle';
import { SITE } from '@/lib/site';
import { InstallButton } from './InstallButton';

export const metadata: Metadata = {
  title: 'Cài app lên điện thoại',
  description: `Cách đưa ${SITE.brand} ra màn hình chính của iPhone và điện thoại Android.`,
};

const GUIDES = [
  {
    title: 'iPhone, iPad',
    steps: [
      'Mở trang này bằng Safari.',
      'Bấm nút Chia sẻ (hình vuông có mũi tên đi lên). Nếu chưa thấy, bấm nút ba chấm trước.',
      'Kéo xuống, chọn "Thêm vào MH chính".',
      'Nếu có mục "Mở dưới dạng ứng dụng web" thì để bật, rồi bấm "Thêm".',
    ],
  },
  {
    title: 'Điện thoại Android',
    steps: [
      'Mở trang này bằng Chrome.',
      'Bấm nút ba chấm ở góc trên bên phải.',
      'Chọn "Thêm vào màn hình chính" hoặc "Cài đặt ứng dụng".',
      'Bấm "Cài đặt" để xác nhận.',
    ],
  },
];

export default function Page() {
  return (
    <>
      <section className="bg-brand-soft px-4 py-12 md:py-14">
        <div className="mx-auto max-w-[820px] text-center">
          <SectionTitle as="h1">Cài app lên điện thoại</SectionTitle>
          <p className="mt-4 text-[15px] leading-7 text-brand-ink font-semibold">
            Mở {SITE.brand} từ màn hình chính như một ứng dụng. Miễn phí, không cần App Store hay CH
            Play.
          </p>
          <InstallButton />
        </div>
      </section>
      <section className="bg-white px-4 py-14 md:py-20">
        <div className="mx-auto max-w-[820px]">
          <p className="rounded-2xl bg-tint-cream p-5 text-[15px] leading-7 text-brand-ink">
            <b>Đang mở từ Zalo hoặc Facebook?</b> Bấm nút menu ở góc màn hình, chọn mở bằng trình
            duyệt (Safari hoặc Chrome), rồi làm theo các bước dưới đây.
          </p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {GUIDES.map((g) => (
              <div key={g.title} className="rounded-2xl border border-gray-200 p-6">
                <h2 className="text-[20px] font-extrabold text-brand-ink">{g.title}</h2>
                <ol className="mt-4 space-y-4">
                  {g.steps.map((s, i) => (
                    <li key={s} className="flex gap-3 text-[15px] leading-7 text-body">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-sky text-[13px] font-extrabold text-brand">
                        {i + 1}
                      </span>
                      {s}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <p className="mt-8 text-[15px] leading-7 text-body">
            Cài xong, hãy mở app và đăng nhập trong app rồi mới làm bài. Bài đang làm dở ở trình
            duyệt có thể không hiện trong app. App cần có mạng để dùng.
          </p>
        </div>
      </section>
    </>
  );
}
