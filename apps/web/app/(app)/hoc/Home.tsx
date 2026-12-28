'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Meter } from '@/components/app/Meter';
import { isStaff, useSession, type Progress } from '@/components/app/Session';
import { BADGES, done, TASKS } from '@/components/app/tasks';
import { Icon, type IconName } from '@/components/Icon';
import { browserApi, type Schemas } from '@/lib/api';
import { slotText } from '@/lib/schedule';
import { THEMES, type Theme } from '@/lib/look';

type Data = {
  exams: Schemas['ExamSummary'][];
  attempts: Schemas['AttemptSummary'][];
  classes: Schemas['ClassSummary'][];
};
type Props = Data & { name: string; progress: Progress; theme: (typeof THEMES)[number] };

/** The first screen after signing in: three layouts, one per theme, over the same numbers. */
export function Home() {
  const { me, progress, progressFailed, look } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const signedIn = !!me;
  // "/" sends every signed-in person here with ?vao=1; the teacher's home is the admin area.
  const leaving = isStaff(me) && new URLSearchParams(window.location.search).has('vao');

  useEffect(() => {
    if (leaving) window.location.replace('/quan-tri');
    else if (me && window.location.search) window.history.replaceState(null, '', '/hoc');
  }, [leaving, me]);

  useEffect(() => {
    if (!signedIn) return;
    Promise.all([
      browserApi.GET('/v1/exams'),
      browserApi.GET('/v1/me/attempts'),
      browserApi.GET('/v1/me/classes'),
    ])
      .then(([e, a, c]) =>
        setData({ exams: e.data ?? [], attempts: a.data ?? [], classes: c.data ?? [] }),
      )
      .catch(() => setFailed(true));
  }, [signedIn]);

  if (me === null)
    return (
      <div className="app-page">
        <section className="mx-auto max-w-[520px] rounded-2xl border border-gray-200 bg-white p-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/art/pip-0.webp" alt="" className="mx-auto h-36" />
          <h1 className="mt-3 text-[26px] font-extrabold text-brand-ink">Đăng nhập để vào học</h1>
          <p className="mt-2 text-[15px] text-body">
            Pip giữ giúp bạn từ đã thuộc, bài đã làm và chuỗi ngày học.
          </p>
          <Link
            href="/dang-nhap?next=/hoc"
            className="mt-6 inline-flex h-12 items-center rounded-md bg-brand px-7 font-bold text-white hover:bg-brand-dark"
          >
            Đăng nhập
          </Link>
          <p className="mt-5 text-[14px] text-body">
            Chưa có tài khoản?{' '}
            <Link href="/dang-ky?next=/hoc" className="font-bold text-brand underline">
              Đăng ký
            </Link>
          </p>
        </section>
      </div>
    );
  if (failed || (progressFailed && !progress))
    return (
      <div className="app-page text-center">
        <p className="mx-auto max-w-[520px] rounded-2xl bg-white p-8 font-bold text-brand-ink">
          Chưa tải được trang học. Bạn kiểm tra mạng rồi tải lại trang nhé.
        </p>
      </div>
    );
  if (!me || !progress || !data || leaving)
    return (
      <div className="app-page" aria-busy="true" aria-label="Đang tải">
        <div className="h-[340px] animate-pulse rounded-2xl bg-white/70" />
        <div className="mt-6 h-[180px] animate-pulse rounded-2xl bg-white/70" />
      </div>
    );

  const props: Props = {
    ...data,
    progress,
    name: givenName(me.name),
    theme: THEMES.find((t) => t.id === look.theme)!,
  };
  const Layout = { atlas: Atlas, orbit: Orbit, tide: Tide }[look.theme];
  return <Layout {...props} />;
}

/** Vietnamese given names come last: "nguyễn văn an" → "An". */
function givenName(name: string) {
  const last = name.trim().split(/\s+/).at(-1)!;
  return last.charAt(0).toLocaleUpperCase('vi') + last.slice(1);
}

// ---------- What to do next ----------

const wordsHref = (classes: Data['classes']) =>
  classes[0] ? `/lop-cua-toi/${classes[0].id}` : '/tu-vung';

/** The first task of the day that is still open. */
function nextStep({ progress, classes }: Pick<Props, 'progress' | 'classes'>) {
  const task = (id: string) => progress.tasks.find((t) => t.id === id)!;
  if (!done(task('words'))) {
    const left = task('words').goal - task('words').value;
    return {
      id: 'words',
      href: wordsHref(classes),
      label: progress.xp === 0 ? 'Học những từ đầu tiên' : 'Học từ vựng',
      hint: `học thêm ${left} từ mới nhé!`,
    };
  }
  if (!done(task('exam')))
    return { id: 'exam', href: '/phong-thi', label: 'Luyện đề', hint: 'thử sức với một đề nhé!' };
  return {
    id: 'badges',
    href: '/huy-hieu',
    label: 'Xem huy hiệu',
    hint: 'hôm nay bạn xong hết nhiệm vụ rồi!',
  };
}

function stations({ progress, classes }: Pick<Props, 'progress' | 'classes'>) {
  const ok = (id: string) => done(progress.tasks.find((t) => t.id === id)!);
  const all = progress.tasks.every(done);
  const list: {
    id: string;
    href: string;
    title: string;
    icon: IconName;
    art: string;
    ok: boolean;
  }[] = [
    {
      id: 'words',
      href: wordsHref(classes),
      title: 'Từ vựng',
      icon: 'layers',
      art: 'earth',
      ok: ok('words'),
    },
    {
      id: 'exam',
      href: '/phong-thi',
      title: 'Luyện đề',
      icon: 'notebook',
      art: 'saturn',
      ok: ok('exam'),
    },
    {
      id: 'streak',
      href: '/huy-hieu',
      title: 'Chuỗi ngày',
      icon: 'flame',
      art: 'luna',
      ok: ok('streak'),
    },
    { id: 'badges', href: '/huy-hieu', title: 'Huy hiệu', icon: 'award', art: 'chest', ok: all },
  ];
  const current = nextStep({ progress, classes }).id;
  return list.map((s) => ({ ...s, current: s.id === current }));
}

function Stations({ map, ...props }: Pick<Props, 'progress' | 'classes'> & { map?: boolean }) {
  return stations(props).map((s, i) => (
    <Link
      key={s.id}
      href={s.href}
      className={`station step-${i} ${s.ok ? 'complete' : ''} ${s.current ? 'current' : ''}`}
    >
      <span className="node">
        {map ? (
          <Icon name={s.ok ? 'check' : s.icon} className="h-6 w-6" strokeWidth={2.5} />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/art/${s.art}.webp`} alt="" />
            {s.ok && <Icon name="check" className="station-tick" strokeWidth={3.5} />}
          </>
        )}
      </span>
      <b>
        {s.title}
        {s.ok && <span className="sr-only"> (xong hôm nay)</span>}
      </b>
    </Link>
  ));
}

function TaskList({
  progress,
  classes,
  art,
}: Pick<Props, 'progress' | 'classes'> & { art?: boolean }) {
  return (
    <ul className="tasklist">
      {progress.tasks.map((t) => {
        const info = TASKS[t.id];
        const ok = done(t);
        return (
          <li key={t.id}>
            <Link
              href={t.id === 'exam' ? info.href : wordsHref(classes)}
              className={`task task-${t.id} ${ok ? 'complete' : ''}`}
            >
              <span className="taskicon">
                {art ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/art/${info.art}.webp`} alt="" />
                ) : (
                  <Icon name={info.icon} className="h-[22px] w-[22px]" />
                )}
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                <strong>{info.name}</strong>
                <small>
                  {ok ? 'Đã hoàn thành' : `${Math.min(t.value, t.goal)} / ${t.goal} ${info.unit}`}
                </small>
              </span>
              <Icon
                name={ok ? 'checkCircle' : 'chevronRight'}
                className={`task-end h-[22px] w-[22px] ${ok ? 'text-green-700' : 'text-body'}`}
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const Counter = ({ progress }: { progress: Progress }) => (
  <span className="counter" aria-label="Nhiệm vụ đã xong">
    {progress.tasks.filter(done).length}/{progress.tasks.length}
  </span>
);

const LevelLabel = ({ progress, theme }: Pick<Props, 'progress' | 'theme'>) => {
  const icons: Record<Theme, IconName> = { atlas: 'mountain', orbit: 'orbit', tide: 'wave' };
  return (
    <Link href="/huy-hieu" className="level-label">
      <Icon name={icons[theme.id]} className="h-[19px] w-[19px]" />
      Cấp {progress.level} <i aria-hidden="true">•</i> {theme.rank}
    </Link>
  );
};

/** Tap the mascot for a tip. */
function Mascot({ theme, progress }: Pick<Props, 'theme' | 'progress'>) {
  const [tip, setTip] = useState(-1);
  const tips = [
    progress.streak > 0
      ? `Bạn đang có chuỗi ${progress.streak} ngày. ${progress.studied_today ? 'Mai gặp lại nhé!' : 'Hôm nay học một chút để giữ chuỗi nhé!'}`
      : 'Học một từ hoặc nộp một bài là bắt đầu chuỗi ngày học rồi.',
    `Còn ${progress.level_size - progress.level_xp} XP nữa là lên cấp ${progress.level + 1}.`,
    'Mỗi câu đúng được 1 XP, mỗi từ mới thuộc được 2 XP.',
  ];
  const pose = tip >= 0 || progress.tasks.every(done) ? 2 : 0;
  return (
    <div className="mascot">
      {tip >= 0 && (
        <p role="status" className="mascot-tip">
          {tips[tip]}
        </p>
      )}
      <button
        type="button"
        aria-label={`Trò chuyện với ${theme.friend}`}
        onClick={() => setTip((t) => (t + 1 < tips.length ? t + 1 : -1))}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/art/${theme.mascot}-${pose}.webp`} alt="" draggable={false} />
      </button>
    </div>
  );
}

// ---------- Atlas ----------

function Atlas(p: Props) {
  const next = nextStep(p);
  const badges = p.progress.badges.filter(done).length;
  return (
    <div className="hoc hoc-atlas">
      <section className="valley">
        <div className="field-note">
          <div className="tape" />
          <LevelLabel {...p} />
          <h1>
            Đường lên
            <br />
            đỉnh Mây
          </h1>
          <p>
            {p.name} ơi, {next.hint}
          </p>
          <Link href={next.href} className="hoc-go">
            <Icon name={next.id === 'badges' ? 'award' : 'play'} className="h-[18px] w-[18px]" />
            {next.label}
          </Link>
        </div>
        <div className="hike">
          <svg
            viewBox="0 0 640 430"
            preserveAspectRatio="none"
            className="track"
            aria-hidden="true"
          >
            <path d="M54 353 C40 211 248 355 232 237 S398 251 408 151 S530 153 570 64" />
          </svg>
          <Stations {...p} map />
          <Mascot {...p} />
        </div>
      </section>
      <div className="atlas-bottom">
        <section className="field-tasks">
          <div className="title-row">
            <h2>
              <Icon name="sun" className="h-7 w-7" /> Nhiệm vụ hôm nay
            </h2>
            <Counter {...p} />
          </div>
          <TaskList {...p} />
        </section>
        <Link href="/huy-hieu" className="passport">
          <span className="flex-1">
            <b>Hộ chiếu của bạn</b>
            <small>
              {badges}/{p.progress.badges.length} huy hiệu
            </small>
            <Meter value={badges} max={p.progress.badges.length} label="Bộ sưu tập huy hiệu" />
          </span>
          <span className="stamp" aria-hidden="true">
            <Icon name="mountain" className="h-9 w-9" />
            <small>Atlas</small>
          </span>
        </Link>
      </div>
      <Study {...p} />
    </div>
  );
}

// ---------- Orbit ----------

function Orbit(p: Props) {
  const next = nextStep(p);
  const finished = p.progress.tasks.filter(done).length;
  const percent = Math.round((finished / p.progress.tasks.length) * 100);
  return (
    <div className="hoc hoc-orbit">
      <section className="space-hero">
        <div className="space-copy">
          <LevelLabel {...p} />
          <h1>Chào {p.name}!</h1>
          <p>
            Còn <b>{p.progress.level_size - p.progress.level_xp} XP</b> để lên cấp{' '}
            {p.progress.level + 1}. Sẵn sàng cất cánh?
          </p>
          <div className="hero-buttons">
            <Link href={next.href} className="hoc-go">
              <Icon name={next.id === 'badges' ? 'award' : 'play'} className="h-[18px] w-[18px]" />
              {next.label}
            </Link>
            {next.id === 'exam' ? (
              <Link href={wordsHref(p.classes)} className="hero-go">
                <Icon name="layers" /> Từ vựng
              </Link>
            ) : (
              <Link href="/phong-thi" className="hero-go">
                <Icon name="notebook" /> Luyện đề
              </Link>
            )}
          </div>
        </div>
        <Mascot {...p} />
      </section>
      <div className="space-grid">
        <section className="panel space-plan">
          <h2>Lộ trình khám phá</h2>
          <p>Hôm nay ghé đủ các trạm nhé</p>
          <div className="planet-route">
            <svg
              className="track"
              viewBox="0 0 700 145"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M80 87 C160 88 170 26 259 32 S371 98 450 93 S542 43 619 45" />
            </svg>
            <Stations {...p} />
          </div>
          <div className="plan-bottom">
            <span>Tiến độ hôm nay</span>
            <Meter value={finished} max={p.progress.tasks.length} label="Tiến độ hôm nay" />
            <strong>{percent}%</strong>
          </div>
        </section>
        <section className="panel">
          <div className="title-row">
            <h2>Nhiệm vụ hôm nay</h2>
            <Counter {...p} />
          </div>
          <TaskList {...p} art />
        </section>
      </div>
      <Study {...p} />
    </div>
  );
}

// ---------- Tide ----------

function Tide(p: Props) {
  const tried = new Set(p.attempts.map((a) => a.exam_id));
  const exam = p.exams.find((e) => !tried.has(e.id)) ?? p.exams[0];
  const next = nextStep(p);
  return (
    <div className="hoc hoc-tide">
      <h1 className="tide-title">Chào {p.name}!</h1>
      <div className="ocean-grid">
        <section className="sea-scene">
          <div className="sea-copy">
            <span>
              <Icon name="bookOpen" className="h-[17px] w-[17px]" />{' '}
              {exam ? 'Đề gợi ý cho bạn' : 'Hôm nay'}
            </span>
            <h2>{exam ? exam.title : 'Học từ vựng cùng Umi'}</h2>
            <p>
              {exam
                ? `${exam.skill} · ${exam.question_count} câu hỏi · ${exam.minutes} phút`
                : `${p.name} ơi, ${next.hint}`}
            </p>
            <Link href={exam ? `/lam-bai/${exam.id}` : next.href} className="sea-go">
              {exam ? 'Bắt đầu luyện đề' : next.label}
              <Icon name="arrowRight" className="h-[19px] w-[19px]" />
            </Link>
          </div>
          <Mascot {...p} />
        </section>
        <Week progress={p.progress} />
        <Study {...p} />
        <section className="panel">
          <div className="title-row">
            <h2>Nhiệm vụ hôm nay</h2>
            <Counter {...p} />
          </div>
          <TaskList {...p} />
        </section>
      </div>
    </div>
  );
}

const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function Week({ progress }: { progress: Progress }) {
  const most = Math.max(...progress.week.map((d) => d.xp), 1);
  // The API's "today" (Vietnam), not the device's.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );
  return (
    <section className="panel week">
      <h2>Tuần này</h2>
      <p className="week-number">
        <b>{progress.week.reduce((n, d) => n + d.xp, 0)}</b> XP
      </p>
      <ol className="chart">
        {progress.week.map((d, i) => (
          <li key={d.date} className={d.date === today ? 'today' : ''}>
            <span>
              <i style={{ height: `${(d.xp / most) * 100}%` }} />
            </span>
            <small>{DAYS[i]}</small>
            <span className="sr-only">: {d.xp} XP</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------- Class, words, last exam: the same list in the three themes ----------

function Study({ classes, attempts, progress }: Props) {
  const last = attempts[0];
  const lines: { href: string; icon: IconName; title: string; sub: string }[] = [
    ...classes.map((c) => ({
      href: `/lop-cua-toi/${c.id}`,
      icon: 'cap' as const,
      title: c.name,
      sub: c.visit
        ? 'Lớp học ghép hôm nay'
        : c.slots.length
          ? slotText(c.slots)
          : 'Chưa có lịch học',
    })),
    ...(classes.length
      ? []
      : [
          {
            href: '/lop-cua-toi',
            icon: 'cap' as const,
            title: 'Vào lớp của cô Nhung',
            sub: 'Nhập mã lớp cô gửi để xem lịch và từ vựng của lớp',
          },
        ]),
    {
      href: '/tu-vung',
      icon: 'layers',
      title: 'Từ vựng theo chủ đề',
      sub: progress.word_count
        ? `Bạn đã thuộc ${progress.word_count} từ`
        : 'Chọn một chủ đề để bắt đầu',
    },
    last
      ? {
          href: `/ket-qua/${last.id}`,
          icon: 'notebook',
          title: `Xem lại: ${last.exam_title}`,
          sub: `Đúng ${last.correct}/${last.total} câu`,
        }
      : {
          href: '/phong-thi',
          icon: 'notebook',
          title: 'Làm đề đầu tiên',
          sub: `Nộp xong được huy hiệu "${BADGES.first_exam.name}"`,
        },
  ];
  return (
    <section className="panel hoc-study">
      <h2>Việc học của bạn</h2>
      <ul>
        {lines.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="lesson-line">
              <span className="round-icon">
                <Icon name={l.icon} className="h-[22px] w-[22px]" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="wrap-anywhere">{l.title}</strong>
                <small>{l.sub}</small>
              </span>
              <span className="open-lesson">
                <Icon name="arrowRight" className="h-[18px] w-[18px]" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
