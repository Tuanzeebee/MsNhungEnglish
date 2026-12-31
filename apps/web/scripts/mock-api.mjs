// Fake API for looking at the website without Docker or a database. Development only: data lives in memory,
// is marked [Dữ liệu mẫu], and passwords are not checked.
//   node apps/web/scripts/mock-api.mjs                                   # port 8090
//   API_INTERNAL_URL=http://localhost:8090 pnpm --filter web dev --port 3100
// Accounts (any password): hocsinh@example.com · moi@example.com (nothing studied yet) · co@example.com (teacher)
import { readFileSync } from 'node:fs';
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT ?? 8090);
const seed = JSON.parse(
  readFileSync(new URL('../../api/db/seed/sample.json', import.meta.url), 'utf8'),
);
const SAMPLE = '[Dữ liệu mẫu]';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const vnDate = (t = Date.now()) => new Date(t + 7 * HOUR).toISOString().slice(0, 10);

let lastId = 1000;
const nextId = () => ++lastId;

// ---------- People ----------
const person = (id, email, name, role) => ({
  id,
  email,
  name,
  role,
  created_at: ago(90 * DAY),
  theme: 'atlas',
  background: 'default',
});
const users = {
  student: person(1, 'hocsinh@example.com', 'Học sinh mẫu', 'student'),
  new: person(2, 'moi@example.com', 'Bạn mới mẫu', 'student'),
  teacher: person(3, 'co@example.com', 'Cô giáo mẫu', 'teacher'),
};

// ---------- Exams ----------
const media = { part: null, image_urls: [], audio_start_ms: null, audio_end_ms: null };
const summary = (id, e, extra = {}) => ({
  id,
  title: e.title,
  skill: e.skill,
  level: e.level,
  minutes: e.minutes,
  cover: e.cover ?? 'blue',
  published: true,
  is_sample: true,
  visibility: 'public',
  audio_url: null,
  attempt_count: 0,
  created_at: ago(20 * DAY),
  price_vnd: 0,
  sale_blurb: '',
  has_pdf: false,
  pdf_url: null,
  ...extra,
});
function build(id, e, extra) {
  let position = 0;
  const sections = e.sections.map((s) => ({
    ...media,
    id: nextId(),
    passage: s.passage ?? null,
    audio_url: null,
    transcript: '',
    ...s.media,
    questions: s.questions.map((q) => ({
      id: nextId(),
      position: ++position,
      number: q.number ?? position,
      prompt: q.prompt,
      explanation: q.explanation,
      options: q.options.map((o) => ({ id: nextId(), ...o })),
    })),
  }));
  return { ...summary(id, e, extra), question_count: position, sections };
}
const pick = (n, words) => words.map((content, i) => ({ content, is_correct: i === n }));
const toeic = {
  title: `${SAMPLE} TOEIC Reading rút gọn`,
  skill: 'TOEIC',
  level: 'Trung cấp',
  minutes: 75,
  cover: 'blue',
  sections: [
    {
      media: { part: 5 },
      questions: [
        ['The manager asked everyone to ___ the report by noon.', 0, 'submit'],
        ['Our new office is ___ located near the station.', 1, 'conveniently'],
        ['Please contact Ms. Tran ___ you have any questions.', 2, 'if'],
      ].map(([prompt, n, word], i) => ({
        prompt,
        number: 101 + i,
        explanation: `Đáp án đúng là "${word}".`,
        options: pick(
          n,
          [
            ['submit', 'submits', 'submitted', 'submitting'],
            ['convenient', 'conveniently', 'convenience', 'conveniences'],
            ['but', 'so', 'if', 'yet'],
          ][i],
        ),
      })),
    },
    {
      passage:
        'To: All staff\nFrom: Office manager\nSubject: Parking area\n\nThe parking area behind the building will be closed on Friday for repairs. Please use the public garage on Le Loi Street. Show your staff card at the entrance to park for free.\n\nThank you for your patience.',
      media: { part: 7 },
      questions: [
        {
          number: 147,
          prompt: 'What is the e-mail mainly about?',
          explanation: 'Email báo bãi đỗ xe sẽ đóng vào thứ Sáu.',
          options: pick(1, [
            'A new staff card',
            'A closed parking area',
            'A building sale',
            'A street name',
          ]),
        },
        {
          number: 148,
          prompt: 'What should employees show to park for free?',
          explanation: '"Show your staff card at the entrance to park for free."',
          options: pick(3, ['A ticket', 'An e-mail', 'A receipt', 'A staff card']),
        },
      ],
    },
  ],
};
const exams = [
  ...seed.exams.map((e, i) =>
    build(i + 1, { ...e, title: e.title }, { attempt_count: [12, 7, 4, 0][i] ?? 0 }),
  ),
  build(5, toeic, { attempt_count: 3 }),
  build(
    6,
    { ...toeic, title: `${SAMPLE} Đề chọn lọc TOEIC số 1` },
    { price_vnd: 49000, sale_blurb: 'Đề mẫu để thử luồng mua đề, có PDF kèm theo.', has_pdf: true },
  ),
  build(
    7,
    { ...seed.exams[0], title: `${SAMPLE} Đề chọn lọc Ngữ pháp`, cover: 'peach' },
    { price_vnd: 29000, sale_blurb: 'Đề mẫu để thử luồng mua đề.' },
  ),
  build(8, { ...seed.exams[1], title: `${SAMPLE} Đề nháp chưa đăng` }, { published: false }),
];
const without = (o, ...keys) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const examSummary = (e) => without(e, 'sections', 'pdf_url');
const publicExam = (e) => ({
  ...examSummary(e),
  sections: e.sections.map((s) => ({
    ...without(s, 'transcript'),
    questions: s.questions.map((q) => ({
      ...without(q, 'explanation'),
      options: q.options.map((o) => ({ id: o.id, content: o.content })),
    })),
  })),
});

// ---------- Attempts ----------
const attempts = [];
function grade(exam, answers, { parts = null, mode = 'exam' } = {}) {
  const sections = exam.sections
    .filter((s) => !parts?.length || parts.includes(s.part))
    .map((s) => ({
      ...without(s, 'id'),
      questions: s.questions.map((q) => {
        const right = q.options.find((o) => o.is_correct).id;
        const chosen = answers.get(q.id) ?? null;
        return {
          ...q,
          chosen_option_id: chosen,
          correct_option_id: right,
          is_correct: chosen === right,
        };
      }),
    }));
  const all = sections.flatMap((s) => s.questions);
  const byPart = Map.groupBy(
    sections.filter((s) => s.part),
    (s) => s.part,
  );
  return {
    mode,
    parts,
    sections,
    correct: all.filter((q) => q.is_correct).length,
    total: all.length,
    part_scores: [...byPart].map(([part, list]) => {
      const qs = list.flatMap((s) => s.questions);
      return { part, correct: qs.filter((q) => q.is_correct).length, total: qs.length };
    }),
  };
}
function finish(a, answers) {
  const exam = exams.find((e) => e.id === a.exam_id);
  Object.assign(a, grade(exam, answers, a), {
    submitted_at: a.submitted_at ?? new Date().toISOString(),
  });
  a.duration_seconds = Math.round((Date.parse(a.submitted_at) - Date.parse(a.started_at)) / 1000);
  return a;
}
for (const [examId, days, wrongEvery] of [
  [1, 0, 5],
  [2, 1, 3],
  [5, 2, 4],
  [1, 3, 2],
  [3, 5, 3],
]) {
  const exam = exams.find((e) => e.id === examId);
  const answers = new Map(
    exam.sections
      .flatMap((s) => s.questions)
      .map((q, i) => [q.id, q.options.find((o) => o.is_correct === (i % wrongEvery !== 1)).id]),
  );
  const a = {
    id: nextId(),
    user: 'student',
    exam_id: examId,
    exam_title: exam.title,
    mode: 'exam',
    parts: null,
    started_at: ago(days * DAY + 9 * 60_000),
    submitted_at: ago(days * DAY + 60_000),
  };
  attempts.push(finish(a, answers));
}
const attemptSummary = (a) => ({
  id: a.id,
  exam_id: a.exam_id,
  exam_title: a.exam_title,
  correct: a.correct,
  total: a.total,
  started_at: a.started_at,
  submitted_at: a.submitted_at,
  duration_seconds: a.duration_seconds,
});

// ---------- Vocabulary ----------
const vocab = seed.vocab_sets.map((s, i) => ({
  id: i + 1,
  slug: s.slug,
  title: s.title,
  icon: s.icon,
  level: ['A2', 'B1', 'B1'][i] ?? '',
  is_sample: true,
  words: s.words.map((w) => ({ id: nextId(), family: '', ...w })),
}));
// word id → when it was first learned; `off` = unmarked later (keeps its XP)
const known = { student: new Map(), new: new Map(), teacher: new Map() };
vocab
  .flatMap((s) => s.words)
  .slice(0, 9)
  .forEach((w, i) => known.student.set(w.id, { at: ago((i < 3 ? 0 : i - 2) * DAY), off: false }));

// Close to apps/api/internal/progress (the streak badge there counts the best streak ever).
function progress(user) {
  const xpByDay = new Map();
  const add = (day, xp) => xpByDay.set(day, (xpByDay.get(day) ?? 0) + xp);
  const best = new Map();
  const mine = attempts.filter((a) => a.user === user && a.submitted_at);
  for (const a of mine) {
    const key = `${vnDate(Date.parse(a.submitted_at))}|${a.exam_id}`;
    best.set(key, Math.max(best.get(key) ?? 0, a.correct));
  }
  for (const [key, xp] of best) add(key.split('|')[0], xp);
  const words = [...known[user].values()];
  for (const w of words) add(vnDate(Date.parse(w.at)), 2);
  const xp = [...xpByDay.values()].reduce((a, b) => a + b, 0);
  const today = vnDate();
  let day = Date.parse(today);
  if (!xpByDay.has(today)) day -= DAY;
  let streak = 0;
  while (xpByDay.has(new Date(day).toISOString().slice(0, 10))) {
    streak++;
    day -= DAY;
  }
  const monday = Date.parse(today) - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const exam_count = new Set(mine.map((a) => a.exam_id)).size;
  const goal = (id, value, target) => ({ id, value, goal: target });
  return {
    xp,
    level: Math.floor(xp / 150) + 1,
    level_xp: xp % 150,
    level_size: 150,
    streak,
    studied_today: xpByDay.has(today),
    word_count: words.length,
    exam_count,
    week: Array.from({ length: 7 }, (_, i) => {
      const date = new Date(monday + i * DAY).toISOString().slice(0, 10);
      return { date, xp: xpByDay.get(date) ?? 0 };
    }),
    tasks: [
      goal('words', words.filter((w) => vnDate(Date.parse(w.at)) === today).length, 5),
      goal('exam', mine.filter((a) => vnDate(Date.parse(a.submitted_at)) === today).length, 1),
      goal('streak', xpByDay.has(today) ? 1 : 0, 1),
    ],
    badges: [
      goal('first_exam', exam_count, 1),
      goal('words_50', words.length, 50),
      goal('streak_7', streak, 7),
      goal('exams_10', exam_count, 10),
    ],
  };
}

// ---------- Classes ----------
const slots = [
  { weekday: 1, start: '18:00', end: '21:00' },
  { weekday: 3, start: '18:00', end: '21:00' },
  { weekday: 5, start: '18:00', end: '21:00' },
];
const oneClass = (id, name, s, progressTo = 8) => ({
  id,
  name,
  batch_size: 8,
  // The first class has every sample topic, the others one.
  vocab_sets: vocab.slice(0, id === 1 ? 3 : 1).map((v, i) => ({
    id: v.id,
    title: v.title,
    level: v.level,
    word_count: v.words.length,
    progress: i ? 0 : Math.min(progressTo, v.words.length),
  })),
  // The first class has finished its first topic.
  current_set_id: progressTo < vocab[0].words.length ? 1 : 2,
  member_count: 3,
  visit: false,
  slots: s,
});
const classes = [
  oneClass(1, `${SAMPLE} TOEIC tối T2-T4-T6`, slots),
  oneClass(2, `${SAMPLE} Giao tiếp sáng T7`, [{ weekday: 6, start: '07:00', end: '10:00' }], 0),
  oneClass(3, `${SAMPLE} Lớp chưa có lịch`, [], 0),
];
const members = [1, 2, 4].map((id) => ({
  id,
  name: `Học sinh mẫu ${id}`,
  email: `hocsinh${id}@example.com`,
}));
const requests = [
  {
    id: 1,
    user_id: 1,
    user_name: 'Học sinh mẫu 1',
    from_class_id: 1,
    from_class_name: classes[0].name,
    to_class_id: 2,
    to_class_name: classes[1].name,
    kind: 'visit',
    visit_date: vnDate(Date.now() + DAY),
    message: 'Em bận thứ Sáu, em xin học ghép một buổi ạ.',
    status: 'pending',
    reply: '',
    created_at: ago(3 * HOUR),
    decided_at: null,
  },
  {
    id: 2,
    user_id: 2,
    user_name: 'Học sinh mẫu 2',
    from_class_id: 1,
    from_class_name: classes[0].name,
    to_class_id: 2,
    to_class_name: classes[1].name,
    kind: 'transfer',
    visit_date: null,
    message: 'Em xin chuyển sang lớp sáng.',
    status: 'approved',
    reply: 'Cô đồng ý nhé.',
    created_at: ago(5 * DAY),
    decided_at: ago(4 * DAY),
  },
];

// ---------- Shop ----------
const shopKeys = 'id title skill level minutes cover question_count has_pdf price_vnd sale_blurb';
const only = (o, keys) => Object.fromEntries(keys.split(' ').map((k) => [k, o[k]]));
const lineOf = (e) => ({ kind: 'exam', id: e.id, title: e.title, price_vnd: e.price_vnd });
function quote(cart) {
  const list = exams.filter((e) => e.price_vnd > 0 && cart.exam_ids?.includes(e.id));
  const sum = list.reduce((n, e) => n + e.price_vnd, 0);
  return {
    lines: list.map(lineOf),
    dropped: [],
    subtotal_vnd: sum,
    discount_vnd: 0,
    total_vnd: sum,
  };
}
const order = (code, status, list, extra = {}) => ({
  code,
  status,
  expired: false,
  ...without(quote({ exam_ids: list.map((e) => e.id) }), 'dropped'),
  exams: list.map((e) => ({ id: e.id, title: e.title })),
  created_at: ago(HOUR),
  expires_at: ago(-23 * HOUR),
  paid_at: status === 'pending' ? null : ago(HOUR / 2),
  payment:
    status === 'pending'
      ? {
          qr_url: '/icons/icon-512.png',
          bank: 'Ngân hàng mẫu',
          account: '0000 0000 0000',
          account_name: 'TAI KHOAN MAU',
          amount_vnd: list.reduce((n, e) => n + e.price_vnd, 0),
          content: code,
        }
      : null,
  ...extra,
});
const orders = [
  order('MAU0001', 'pending', [exams[5]]),
  order('MAU0002', 'paid', [exams[6]], { created_at: ago(3 * DAY), paid_at: ago(3 * DAY) }),
];
const staffOrder = (o) => ({
  buyer_name: 'Học sinh mẫu 1',
  buyer_email: 'hocsinh1@example.com',
  refunded_at: o.status === 'refunded' ? ago(HOUR) : null,
  confirmed_by: null,
  note: '',
  ...o,
});
const transfers = [
  {
    id: 1,
    amount_vnd: 40000,
    content: 'MAU0001 chuyen thieu',
    reference: 'FTMAU1',
    bank_time: '2026-12-28 09:15:00',
    received_at: ago(HOUR),
    status: 'review',
    reason: 'amount',
    order_code: 'MAU0001',
    resolved_by: null,
    note: '',
  },
];

// ---------- Book imports ----------
const drafts = (book) =>
  [
    ['ready', 100, 2],
    ['running', 45, 0],
    ['published', 100, 0],
    ['failed', 100, 0],
  ].map(([status, percent, flag_count], i) => ({
    id: book * 10 + i,
    test_no: i + 1,
    status,
    progress: percent,
    flag_count,
    error: status === 'failed' ? 'Không đọc được trang 12.' : null,
    exam_id: status === 'published' ? 5 : null,
  }));
const book = (id, title, status) => ({
  id,
  title,
  kind: 'book',
  status,
  auto_ai: false,
  files: [
    { path: 'sach-mau/reading.pdf', key: 'uploads/mau.pdf', size: 1_200_000, kind: 'doc' },
    { path: 'sach-mau/test1.mp3', key: 'uploads/mau.mp3', size: 9_800_000, kind: 'audio' },
  ],
  unrecognized: [],
  error: status === 'failed' ? 'File PDF bị hỏng.' : null,
  created_at: ago(2 * DAY),
  drafts: drafts(id),
});
const books = [
  book(1, `${SAMPLE} Sách luyện đề`, 'ready'),
  book(2, `${SAMPLE} Sách đang đọc`, 'running'),
  book(3, `${SAMPLE} Sách bị lỗi`, 'failed'),
];
const input = (e) => ({
  ...only(e, 'title skill level minutes cover visibility audio_url published price_vnd sale_blurb'),
  pdf_url: null,
  sections: e.sections.map((s) => ({
    ...without(s, 'id'),
    questions: s.questions.map((q) => ({
      ...only(q, 'number prompt explanation'),
      options: q.options.map((o) => only(o, 'content is_correct')),
    })),
  })),
});
const draftDetail = (id) => ({
  id,
  book_id: 1,
  test_no: 1,
  status: 'ready',
  draft: { exam: input(exams[4]), sources: [], pages: [] },
  flags: [
    {
      path: 'sections[0].questions[1]',
      kind: 'low_conf',
      message: 'Chữ mờ, cô xem lại câu này.',
    },
  ],
  notes: [],
  error: null,
  exam_id: null,
  page_base_url: '',
  ai_enabled: false,
});

const showcase = [];

// ---------- Routes ----------
class Fail extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}
const need = (me) => {
  if (!me) throw new Fail(401, 'unauthenticated', 'Bạn cần đăng nhập.');
  return me;
};
const staff = (me) => {
  if (need(me) !== 'teacher') throw new Fail(403, 'forbidden', 'Chỉ dành cho giáo viên.');
};
const found = (x) => {
  if (!x) throw new Fail(404, 'not_found', 'Không tìm thấy.');
  return x;
};
const byId = (list, id) => found(list.find((x) => x.id === Number(id)));

const session = (key) => [
  `access_token=${key}; Path=/; HttpOnly; SameSite=Lax`,
  `refresh_token=${key}; Path=/; HttpOnly; SameSite=Lax`,
];

// ---------- Word banks (teacher) ----------
const word = (
  id,
  w = '',
  meaning = '',
  family = '',
  part_of_speech = '',
  ipa = '',
  example = '',
) => ({
  id,
  word: w,
  meaning,
  family,
  part_of_speech,
  ipa,
  example,
});
const deck = (id, title, class_count, words, level = '', isPublic = false) => ({
  id,
  title,
  level,
  public: isPublic,
  class_count,
  word_count: words.length,
  words: words.map((w) => ({ ...word(null), ...w, id: w.id ?? nextId() })),
});
// Vocabulary files "read by the AI"
const AI = process.env.MOCK_AI !== '0';
const vocabFiles = [];
// Saving the words of a file drops it, so they cannot be saved twice.
const takeVocabFile = (id) => {
  if (!id) return;
  const i = vocabFiles.findIndex((f) => f.id === id);
  if (i < 0)
    throw new Fail(
      409,
      'conflict',
      'File này đã được lưu vào kho hoặc đã bỏ, nên không lưu thêm lần nữa.',
    );
  vocabFiles.splice(i, 1);
};
const readWords = [
  ['society', 'xã hội', 'social adj.', 'n.', '/səˈsaɪəti/', 'We live in a modern society.', []],
  ['local', 'địa phương', '', 'adj.', '/ˈləʊkl/', 'She works at a local shop.', ['ipa', 'example']],
  [
    'power',
    'quyền lực',
    '',
    'n.',
    '/ˈpaʊə(r)/',
    'Knowledge is power.',
    ['meaning', 'part_of_speech'],
  ],
].map(([w, meaning, family, part_of_speech, ipa, example, ai]) => {
  return { word: w, meaning, family, part_of_speech, ipa, example, ai };
});

const decks = [
  deck(
    501,
    `${SAMPLE} Kho 120 từ`,
    2,
    Array.from({ length: 120 }, (_, i) =>
      word(
        null,
        `word${i + 1}`,
        `nghĩa ${i + 1}`,
        '',
        'n.',
        '/wɜːd/',
        `Example sentence ${i + 1}.`,
      ),
    ),
  ),
];

const routes = {
  'POST /v1/auth/login': ({ body, cookies }) => {
    const hit = Object.entries(users).find(([, u]) => u.email === body.email);
    if (!hit) throw new Fail(401, 'unauthenticated', 'Email hoặc mật khẩu không đúng.');
    cookies.push(...session(hit[0]));
    return { user: hit[1] };
  },
  'POST /v1/auth/register': ({ cookies }) => {
    cookies.push(...session('new'));
    return { user: users.new };
  },
  'POST /v1/auth/refresh': () => {
    throw new Fail(401, 'unauthenticated', 'Phiên đăng nhập đã hết hạn.');
  },
  'POST /v1/auth/logout': ({ cookies }) => {
    cookies.push('access_token=; Path=/; Max-Age=0', 'refresh_token=; Path=/; Max-Age=0');
  },
  'GET /v1/me': ({ me }) => users[need(me)],
  'PUT /v1/me/look': ({ me, body }) => Object.assign(users[need(me)], body),
  'GET /v1/me/progress': ({ me }) => progress(need(me)),
  'GET /v1/me/attempts': ({ me }) => {
    need(me);
    return attempts
      .filter((a) => a.user === me && a.submitted_at)
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
      .map(attemptSummary);
  },
  'GET /v1/me/known-words': ({ me }) => ({
    word_ids: [...known[need(me)]].filter(([, w]) => !w.off).map(([id]) => id),
  }),
  'PUT /v1/me/known-words': ({ me, body }) => {
    const mine = known[need(me)];
    for (const [id, w] of mine) w.off = !body.word_ids.includes(id);
    for (const id of body.word_ids)
      if (!mine.has(id)) mine.set(id, { at: new Date().toISOString(), off: false });
    return { word_ids: body.word_ids };
  },
  'GET /v1/exams': ({ me }) =>
    exams.filter((e) => me === 'teacher' || (e.published && e.price_vnd === 0)).map(examSummary),
  'GET /v1/exams/:id': ({ id }) => publicExam(byId(exams, id)),
  'POST /v1/exams': () => exams[0],
  'PUT /v1/exams/:id': ({ id }) => byId(exams, id),
  'DELETE /v1/exams/:id': () => undefined,
  'GET /v1/manage/exams/:id': ({ id }) => byId(exams, id),
  'GET /v1/manage/exams/:id/attempts': ({ id }) => ({
    exam_title: byId(exams, id).title,
    attempts: attempts
      .filter((a) => a.exam_id === Number(id))
      .map((a) => ({
        ...without(attemptSummary(a), 'exam_id', 'exam_title'),
        student_id: 1,
        student_name: 'Học sinh mẫu 1',
        student_email: 'hocsinh1@example.com',
        mode: a.mode,
        parts: a.parts,
        status: 'submitted',
      })),
  }),
  'POST /v1/exams/:id/attempts': ({ me, id, body }) => {
    const exam = byId(exams, id);
    const a = {
      id: nextId(),
      user: need(me),
      exam_id: exam.id,
      exam_title: exam.title,
      mode: body?.mode ?? 'exam',
      parts: body?.parts?.length ? body.parts : null,
      started_at: new Date().toISOString(),
      deadline_at: ago(-exam.minutes * 60_000),
    };
    attempts.push(a);
    return only(a, 'id exam_id mode parts started_at deadline_at');
  },
  'GET /v1/attempts/:id': ({ me, id }) => {
    need(me);
    const a = byId(attempts, id);
    if (!a.submitted_at) throw new Fail(409, 'conflict', 'Bài này chưa nộp.');
    return {
      ...attemptSummary(a),
      ...only(a, 'mode parts part_scores sections'),
      locked: false,
      student_name: me === 'teacher' ? 'Học sinh mẫu 1' : null,
      exam_audio_url: null,
    };
  },
  'POST /v1/attempts/:id/submit': ({ me, id, body }) => {
    need(me);
    const a = byId(attempts, id);
    finish(a, new Map(body.answers.map((x) => [x.question_id, x.option_id])));
    return routes['GET /v1/attempts/:id']({ me, id });
  },
  'GET /v1/vocab-sets': () => vocab,
  'POST /v1/leads': () => ({ id: nextId(), created_at: new Date().toISOString() }),
  'GET /v1/showcase': ({ query }) => showcase.filter((s) => s.kind === query.get('kind')),
  'POST /v1/manage/showcase': ({ body }) => {
    const empty = Object.fromEntries(
      'subtitle image_url note achievement certificate education experience score exam'
        .split(' ')
        .map((k) => [k, '']),
    );
    const item = { id: nextId(), ...empty, ...body };
    showcase.push(item);
    return item;
  },
  'PUT /v1/manage/showcase/order': () => undefined,
  'PUT /v1/manage/showcase/:id': ({ id, body }) => Object.assign(byId(showcase, id), body),
  'DELETE /v1/manage/showcase/:id': ({ id }) => {
    showcase.splice(showcase.indexOf(byId(showcase, id)), 1);
  },
  'GET /v1/shop': () => ({
    enabled: true,
    exams: exams.filter((e) => e.price_vnd > 0).map((e) => only(e, shopKeys)),
  }),
  'POST /v1/shop/quote': ({ body }) => quote(body),
  'POST /v1/orders': ({ me, body }) => {
    need(me);
    const list = exams.filter((e) => body.exam_ids?.includes(e.id));
    const o = order(`MAU${nextId()}`, 'pending', list);
    orders.unshift(o);
    return o;
  },
  'GET /v1/orders/:id': ({ me, id }) => {
    need(me);
    return found(orders.find((o) => o.code === id));
  },
  'GET /v1/me/orders': ({ me }) => (need(me) === 'student' ? orders : []),
  'GET /v1/me/purchases': ({ me }) =>
    need(me) === 'student'
      ? [
          {
            ...only(exams[6], 'id title skill level minutes cover question_count'),
            has_pdf: true,
            has_audio: false,
          },
        ]
      : [],
  'GET /v1/manage/orders': ({ query }) =>
    orders.map(staffOrder).filter((o) => !query.get('status') || o.status === query.get('status')),
  'GET /v1/manage/bank-transactions': ({ query }) =>
    transfers.filter((t) => !query.get('status') || t.status === query.get('status')),
  'GET /v1/imports': () => ({ ai_enabled: false, books: books.map((b) => without(b, 'drafts')) }),
  'GET /v1/imports/:id': ({ id }) => byId(books, id),
  'GET /v1/import-drafts/:id': ({ id }) => draftDetail(Number(id)),
  'PUT /v1/import-drafts/:id': ({ id }) => draftDetail(Number(id)),
  'GET /v1/manage/vocab-sets': () => decks.map((d) => without(d, 'words')),
  // Tab-separated only, STT first: the real reader is internal/vocab/parse.go.
  'POST /v1/manage/vocab-sets/parse': ({ body }) => ({
    words: body.text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => l.split(l.includes('\t') ? '\t' : ','))
      .map((c) => word(null, ...(/^\d*$/.test(c[0]) ? c.slice(1) : c)))
      .map((w) => without(w, 'id')),
    errors: [],
  }),
  'POST /v1/manage/vocab-sets': ({ body }) => {
    takeVocabFile(body.import_id);
    const id = nextId();
    decks.unshift(deck(id, body.title, 0, body.words, body.level));
    return { id };
  },
  'GET /v1/manage/vocab-sets/:id': ({ id }) => byId(decks, id),
  'PUT /v1/manage/vocab-sets/:id/words': ({ id, body }) => {
    const d = byId(decks, id);
    const { update = [], delete: gone = [], add = [] } = body;
    if ([...update.map((w) => w.id), ...gone].some((x) => !d.words.some((w) => w.id === x)))
      throw new Fail(409, 'conflict', 'Kho vừa được sửa ở nơi khác, cô tải lại trang rồi sửa lại.');
    takeVocabFile(body.import_id);
    const now = d.words
      .filter((w) => !gone.includes(w.id))
      .map((w) => update.find((u) => u.id === w.id) ?? w);
    return Object.assign(
      d,
      deck(d.id, d.title, d.class_count, [...now, ...add], d.level, d.public),
    );
  },
  'PUT /v1/manage/vocab-sets/:id': ({ id, body }) => Object.assign(byId(decks, id), body),
  'DELETE /v1/manage/vocab-sets/:id': ({ id }) => {
    decks.splice(decks.indexOf(byId(decks, id)), 1);
  },
  // A file waits 4 s, is read for 6 s, then is ready; "loi…" fails. AI off: MOCK_AI=0.
  'GET /v1/manage/vocab-imports': () => ({
    ai_enabled: AI,
    imports: vocabFiles.map((f) => without(f, 'words', 'notes', 'since')),
  }),
  'POST /v1/manage/vocab-imports': ({ body }) => {
    if (!AI) throw new Fail(409, 'conflict', 'Chưa cài khóa AI nên chưa đọc file được.');
    const f = {
      id: nextId(),
      file_name: body.file_name,
      status: 'queued',
      done: 0,
      total: 0,
      word_count: 0,
      error: null,
      created_at: ago(0),
      set_id: body.set_id ?? null,
      words: [],
      notes: [],
      since: Date.now(),
    };
    vocabFiles.unshift(f);
    return without(f, 'words', 'notes', 'since');
  },
  'GET /v1/manage/vocab-imports/:id': ({ id }) => {
    const f = byId(vocabFiles, id);
    const age = Date.now() - f.since;
    if (f.file_name.startsWith('loi')) {
      Object.assign(f, {
        status: 'failed',
        error: 'File PDF có mật khẩu. Cô bỏ mật khẩu rồi tải lại.',
      });
    } else if (age > 4000 && age <= 10000)
      Object.assign(f, { status: 'running', done: 2, total: 8 });
    else if (age > 10000)
      Object.assign(f, {
        status: 'ready',
        done: 8,
        total: 8,
        word_count: readWords.length,
        words: readWords,
        notes: ['Trang 5: AI không đọc được, cô nhập tay trang này.'],
      });
    return without(f, 'since');
  },
  'DELETE /v1/manage/vocab-imports/:id': ({ id }) => {
    vocabFiles.splice(vocabFiles.indexOf(byId(vocabFiles, id)), 1);
  },
  'POST /v1/uploads/presign': ({ body }) => {
    const ext = body.content_type === 'application/pdf' ? 'pdf' : 'docx';
    const key = `uploads/2026/12/0123456789abcdef01234567.${ext}`;
    return { upload_url: '/api/v1/mock-upload', public_url: `/x/${key}`, key, expires_at: ago(0) };
  },
  'PUT /v1/mock-upload': () => ({}),
  'GET /v1/manage/students': () => ({
    items: members.map((m, i) => ({
      ...m,
      created_at: ago((i + 1) * 9 * DAY),
      classes: i === 2 ? [] : [{ id: 1, name: classes[0].name }],
    })),
    total: members.length,
    page_size: 50,
  }),
  'GET /v1/manage/classes': () => classes,
  'GET /v1/manage/classes/:id': ({ id }) => ({
    ...byId(classes, id),
    join_code: 'MAU234',
    members,
    sessions: [
      {
        id: 1,
        vocab_set_id: 1,
        vocab_set_title: vocab[0].title,
        from: 1,
        to: 8,
        kind: 'normal',
        ended_at: ago(3 * DAY),
      },
    ],
  }),
  'PUT /v1/manage/classes/:id': ({ id, body: { vocab_set_ids, ...rest } }) => {
    const c = byId(classes, id);
    const known = [...c.vocab_sets, ...decks.map((d) => ({ ...d, progress: 0 }))];
    if (vocab_set_ids)
      c.vocab_sets = vocab_set_ids.map((x) =>
        only(byId(known, x), 'id title level word_count progress'),
      );
    c.current_set_id = c.vocab_sets.find((d) => d.progress < d.word_count)?.id ?? null;
    return Object.assign(c, rest);
  },
  'PUT /v1/manage/classes/:id/vocab-sets/:setId': ({ id, setId, body }) => {
    const c = byId(classes, id);
    Object.assign(byId(c.vocab_sets, setId), body);
    return c;
  },
  'POST /v1/manage/classes/:id/sessions': ({ id }) => byId(classes, id),
  'GET /v1/me/classes': ({ me }) => (need(me) === 'student' ? classes.slice(0, 1) : []),
  'GET /v1/classes/:id': ({ me, id }) => {
    need(me);
    return {
      ...only(byId(classes, id), 'id name batch_size vocab_sets current_set_id'),
    };
  },
  'GET /v1/classes/:id/vocab-sets/:setId': ({ me, setId }) => {
    need(me);
    return { words: byId([...vocab, ...decks], setId).words };
  },
  'GET /v1/class-codes/:id': ({ me }) => {
    need(me);
    return { ...only(classes[1], 'id name slots'), member: false };
  },
  'POST /v1/class-codes/:id/join': ({ me }) => {
    need(me);
    return { ...only(classes[1], 'id name slots'), member: true };
  },
  'GET /v1/class-directory': () => classes.map((c) => only(c, 'id name')),
  'GET /v1/me/class-requests': ({ me }) => (need(me) === 'student' ? requests : []),
  'POST /v1/me/class-requests': ({ body }) => ({ ...requests[0], id: nextId(), ...body }),
  'GET /v1/manage/class-requests': ({ query }) =>
    requests.filter((r) => !query.get('status') || r.status === query.get('status')),
};
const table = Object.entries(routes).map(([key, run]) => {
  const [method, path] = key.split(' ');
  return {
    method,
    run,
    manage: path.startsWith('/v1/manage') || path.startsWith('/v1/import'),
    re: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
  };
});

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://mock');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const cookies = [];
    let status = 200;
    let out;
    try {
      const hit = table.find((r) => r.method === req.method && r.re.test(url.pathname));
      if (!hit) throw new Fail(501, 'mock', `API giả chưa có ${req.method} ${url.pathname}`);
      const key = /(?:^|; )access_token=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
      const me = users[key] ? key : null;
      if (hit.manage) staff(me);
      out = hit.run({
        me,
        cookies,
        query: url.searchParams,
        ...url.pathname.match(hit.re).groups,
        body:
          /json/.test(req.headers['content-type'] ?? '') && chunks.length
            ? JSON.parse(Buffer.concat(chunks).toString())
            : undefined,
      });
      if (out === undefined) status = 204;
    } catch (e) {
      status = e.status ?? 500;
      out = { error: { code: e.code ?? 'internal', message: e.message } };
      if (status >= 500) console.error(req.method, url.pathname, e.message);
    }
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(status === 204 ? undefined : JSON.stringify(out));
  })
  .listen(PORT, () => console.log(`API giả: http://localhost:${PORT}`));
