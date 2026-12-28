'use client';

import Link from 'next/link';
import { Meter } from '@/components/app/Meter';
import { useSession } from '@/components/app/Session';
import { BADGES, done, TASKS } from '@/components/app/tasks';
import { Icon } from '@/components/Icon';
import { THEMES } from '@/lib/look';

const card = 'rounded-2xl border border-gray-200 bg-white p-5 md:p-6';

/** Level, streak, today's tasks and badges. All of it is computed by the server from exams and known words. */
export function Badges() {
  const { me, progress, progressFailed, look } = useSession();
  if (me === null)
    return (
      <div className={`${card} mx-auto max-w-[520px] text-center`}>
        <p className="font-bold text-brand-ink">Đăng nhập để xem XP, chuỗi ngày và huy hiệu.</p>
        <Link
          href="/dang-nhap?next=/huy-hieu"
          className="mt-5 inline-flex h-11 items-center rounded-md bg-brand px-6 font-bold text-white hover:bg-brand-dark"
        >
          Đăng nhập
        </Link>
      </div>
    );
  if (progressFailed && !progress)
    return (
      <p role="alert" className="font-bold text-danger">
        Chưa tải được huy hiệu. Bạn kiểm tra mạng rồi tải lại trang nhé.
      </p>
    );
  if (!progress) return <div className="h-80 animate-pulse rounded-2xl bg-gray-100" />;

  const theme = THEMES.find((t) => t.id === look.theme)!;
  const left = progress.level_size - progress.level_xp;
  const stats = [
    { icon: 'flame', value: progress.streak, label: 'ngày học liền' },
    { icon: 'layers', value: progress.word_count, label: 'từ đã thuộc' },
    { icon: 'notebook', value: progress.exam_count, label: 'đề đã làm' },
  ];

  return (
    <div className="space-y-6">
      <section className={`${card} flex flex-col items-center gap-5 sm:flex-row sm:gap-8`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/art/${theme.mascot}-2.webp`} alt="" className="h-36 w-auto md:h-44" />
        <div className="w-full flex-1">
          <h2 className="text-[24px] font-extrabold text-brand-ink">
            Cấp {progress.level} · {theme.rank}
          </h2>
          <p className="mt-1 mb-3 text-[15px] font-semibold text-body">
            {progress.xp.toLocaleString('vi-VN')} XP · còn {left} XP lên cấp {progress.level + 1}
          </p>
          <Meter value={progress.level_xp} max={progress.level_size} label="Kinh nghiệm" />
          <dl className="mt-5 grid grid-cols-3 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="rounded-xl bg-brand-soft p-3 text-center">
                <Icon name={s.icon} className="mx-auto h-5 w-5 text-brand" />
                <dd className="mt-1 text-[22px] leading-tight font-extrabold text-brand-ink">
                  {s.value}
                </dd>
                <dt className="text-[13px] font-semibold text-body">{s.label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-[20px] font-extrabold text-brand-ink">Huy hiệu</h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {progress.badges.map((b) => {
            const info = BADGES[b.id];
            const got = done(b);
            return (
              <li
                key={b.id}
                className={`rounded-xl border p-3 text-center sm:p-4 ${got ? 'border-sun bg-tint-cream' : 'border-gray-200'}`}
              >
                <span
                  className={`mx-auto grid h-16 w-16 place-items-center rounded-full border-4 border-double ${got ? 'border-tint-cream-ink bg-tint-cream text-tint-cream-ink' : 'border-gray-300 bg-gray-100 text-gray-500'}`}
                >
                  <Icon name={got ? info.icon : 'lock'} className="h-7 w-7" />
                </span>
                <h3 className="mt-3 text-[16px] font-extrabold text-brand-ink">{info.name}</h3>
                <p className="mt-0.5 mb-3 text-[13px] font-semibold text-body">
                  {got ? 'Đã đạt' : info.how}
                </p>
                {!got && (
                  <>
                    <Meter value={b.value} max={b.goal} label={info.name} />
                    <p className="mt-1.5 text-[13px] font-bold text-body">
                      {b.value}/{b.goal} {info.unit}
                    </p>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-[20px] font-extrabold text-brand-ink">Nhiệm vụ hôm nay</h2>
          <ul className="mt-2 divide-y divide-gray-200">
            {progress.tasks.map((t) => {
              const info = TASKS[t.id];
              const ok = done(t);
              return (
                <li key={t.id}>
                  <Link href={info.href} className="flex min-h-[68px] items-center gap-3 py-2">
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-sky text-brand">
                      <Icon name={info.icon} className="h-[22px] w-[22px]" />
                    </span>
                    <span className="flex-1">
                      <b className="block text-[15px] text-brand-ink">{info.name}</b>
                      <span className="text-[13px] font-semibold text-body">
                        {ok
                          ? 'Đã hoàn thành'
                          : `${Math.min(t.value, t.goal)} / ${t.goal} ${info.unit}`}
                      </span>
                    </span>
                    <Icon
                      name={ok ? 'checkCircle' : 'chevronRight'}
                      className={`h-[22px] w-[22px] ${ok ? 'text-green-700' : 'text-body'}`}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={card}>
          <h2 className="text-[20px] font-extrabold text-brand-ink">Cách tính XP</h2>
          <ul className="mt-4 space-y-3 text-[15px] leading-6 text-brand-ink">
            <li className="flex gap-3">
              <Icon name="notebook" className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
              <span>
                <b>1 XP mỗi câu đúng.</b> Mỗi đề tính một lần mỗi ngày, lấy lần bạn làm tốt nhất.
              </span>
            </li>
            <li className="flex gap-3">
              <Icon name="layers" className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
              <span>
                <b>2 XP mỗi từ mới thuộc.</b> Bỏ đánh dấu để ôn lại không làm mất XP.
              </span>
            </li>
            <li className="flex gap-3">
              <Icon name="flame" className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
              <span>
                <b>Chuỗi ngày</b> tăng khi hôm đó bạn nộp bài hoặc thuộc thêm từ mới.
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
