// =====================================================================
//  DỮ LIỆU MẪU + LƯU TRỮ TẠM (localStorage)
//  Bản HTML này chưa có máy chủ: đề cô tạo ở trang Quản trị được lưu
//  trong trình duyệt. Khi làm backend, thay các hàm Store.* bằng gọi API.
// =====================================================================

const DEFAULT_EXAMS = [
  {
    id: 'grammar-01',
    title: 'Ngữ pháp nền tảng - Đề số 1',
    skill: 'Grammar',
    level: 'Cơ bản',
    minutes: 10,
    attempts: 0,
    cover: 'mint',
    img: 'girlWriting',
    questions: [
      { q: 'She ___ to school every day.', options: ['go', 'goes', 'going', 'gone'], answer: 1, explain: 'Chủ ngữ số ít "She" ở thì hiện tại đơn → động từ thêm -es: goes.' },
      { q: 'They ___ watching TV when I called.', options: ['was', 'were', 'are', 'is'], answer: 1, explain: 'Quá khứ tiếp diễn với chủ ngữ số nhiều "They" → were + V-ing.' },
      { q: 'I have lived here ___ 2019.', options: ['for', 'since', 'in', 'from'], answer: 1, explain: '"since" + mốc thời gian; "for" + khoảng thời gian.' },
      { q: 'This book is ___ than that one.', options: ['interesting', 'more interesting', 'most interesting', 'the more interesting'], answer: 1, explain: 'So sánh hơn của tính từ dài: more + adj + than.' },
      { q: 'If it ___ tomorrow, we will stay at home.', options: ['rains', 'rained', 'will rain', 'raining'], answer: 0, explain: 'Câu điều kiện loại 1: If + hiện tại đơn, will + V.' },
      { q: 'There isn\'t ___ milk left in the fridge.', options: ['some', 'many', 'any', 'a few'], answer: 2, explain: 'Câu phủ định với danh từ không đếm được dùng "any".' },
      { q: 'He is good ___ playing the guitar.', options: ['in', 'on', 'at', 'with'], answer: 2, explain: 'Cụm cố định: be good at + V-ing / N.' },
      { q: 'The letter ___ yesterday.', options: ['sent', 'was sent', 'is sent', 'has sent'], answer: 1, explain: 'Bị động thì quá khứ đơn: was/were + V3.' },
      { q: 'I\'m looking forward to ___ you soon.', options: ['see', 'seeing', 'saw', 'to see'], answer: 1, explain: 'look forward to + V-ing ("to" ở đây là giới từ).' },
      { q: 'Neither Tom nor his friends ___ coming.', options: ['is', 'are', 'was', 'be'], answer: 1, explain: 'Neither…nor: động từ chia theo chủ ngữ gần nhất "his friends" → are.' },
    ],
  },
  {
    id: 'toeic-p5-01',
    title: 'Đề trải nghiệm TOEIC Reading - Part 5',
    skill: 'Reading',
    level: 'Trung cấp',
    minutes: 8,
    attempts: 0,
    cover: 'blue',
    img: 'manHeadphones',
    questions: [
      { q: 'All employees are required to submit their reports ___ Friday.', options: ['by', 'until', 'since', 'within'], answer: 0, explain: '"by + thời điểm" = hạn chót, không muộn hơn.' },
      { q: 'The new software will make data entry much more ___.', options: ['efficiency', 'efficient', 'efficiently', 'efficiencies'], answer: 1, explain: 'Sau "more" (bổ nghĩa cho "make … adj") cần tính từ: efficient.' },
      { q: 'Ms. Lee ___ the marketing team since last March.', options: ['leads', 'led', 'has led', 'is leading'], answer: 2, explain: '"since last March" → hiện tại hoàn thành.' },
      { q: 'Please contact our customer service department ___ you have any questions.', options: ['should', 'unless', 'if', 'whether'], answer: 2, explain: 'Mệnh đề điều kiện thông thường: if you have any questions.' },
      { q: 'The conference room is ___ for the board meeting this afternoon.', options: ['reserved', 'reserving', 'reserve', 'reservation'], answer: 0, explain: 'Bị động be + V3: is reserved.' },
      { q: 'Applicants must have ___ two years of experience in sales.', options: ['at least', 'at most', 'less', 'much'], answer: 0, explain: '"at least" = tối thiểu, hợp nghĩa yêu cầu tuyển dụng.' },
      { q: 'The manager asked the staff to work ___ to finish the project on time.', options: ['collaborate', 'collaborative', 'collaboratively', 'collaboration'], answer: 2, explain: 'Bổ nghĩa cho động từ "work" → trạng từ.' },
      { q: '___ the heavy rain, the outdoor event was not cancelled.', options: ['Although', 'Despite', 'Because of', 'However'], answer: 1, explain: 'Despite + danh từ/cụm danh từ; Although + mệnh đề.' },
    ],
  },
  {
    id: 'vocab-work-01',
    title: 'Từ vựng chủ đề Công việc - Kiểm tra nhanh',
    skill: 'Vocabulary',
    level: 'Cơ bản',
    minutes: 5,
    attempts: 0,
    cover: 'peach',
    img: 'womanLaptop',
    questions: [
      { q: '"Deadline" nghĩa là gì?', options: ['Hạn chót', 'Cuộc họp', 'Lương thưởng', 'Nghỉ phép'], answer: 0, explain: 'deadline (n): hạn chót.' },
      { q: 'Từ nào nghĩa là "đồng nghiệp"?', options: ['Customer', 'Colleague', 'Supplier', 'Manager'], answer: 1, explain: 'colleague (n): đồng nghiệp.' },
      { q: '"Promote" trong "She was promoted last year" nghĩa là?', options: ['Quảng cáo', 'Thăng chức', 'Sa thải', 'Chuyển nhà'], answer: 1, explain: 'be promoted: được thăng chức.' },
      { q: 'Từ nào là "đơn xin việc"?', options: ['Application', 'Invoice', 'Contract', 'Receipt'], answer: 0, explain: 'application (n): đơn ứng tuyển.' },
      { q: '"Salary" nghĩa là?', options: ['Thuế', 'Lương', 'Hợp đồng', 'Phúc lợi'], answer: 1, explain: 'salary (n): lương (thường theo tháng/năm).' },
      { q: 'Từ nào nghĩa là "cuộc phỏng vấn"?', options: ['Interview', 'Overview', 'Review', 'Preview'], answer: 0, explain: 'interview (n): cuộc phỏng vấn.' },
    ],
  },
  {
    id: 'reading-01',
    title: 'Đọc hiểu đoạn ngắn - Đề số 1',
    skill: 'Reading',
    level: 'Cơ bản',
    minutes: 10,
    attempts: 0,
    cover: 'cream',
    img: 'deskStudy',
    passage: `Dear Mr. Brown,\n\nThank you for choosing Green Garden Hotel for your stay from June 10 to June 13. Your room is a double room with a city view. Breakfast is served from 6:30 to 9:30 a.m. in the restaurant on the second floor. Free parking is available for all guests. If you would like a late check-out, please let the front desk know one day in advance. A small fee may apply.\n\nWe look forward to welcoming you.\n\nBest regards,\nAnna Smith\nGuest Services`,
    questions: [
      { q: 'What is the purpose of the letter?', options: ['To cancel a booking', 'To confirm a hotel stay', 'To advertise a restaurant', 'To apply for a job'], answer: 1, explain: 'Thư cảm ơn và xác nhận thông tin phòng đã đặt.' },
      { q: 'How many nights will Mr. Brown stay?', options: ['Two', 'Three', 'Four', 'Ten'], answer: 1, explain: 'Từ 10 đến 13 tháng 6 = 3 đêm.' },
      { q: 'Where is breakfast served?', options: ['In the guest\'s room', 'On the first floor', 'On the second floor', 'In the garden'], answer: 2, explain: '"in the restaurant on the second floor".' },
      { q: 'What should guests do to get a late check-out?', options: ['Pay online', 'Call Anna Smith', 'Tell the front desk a day earlier', 'Send an email'], answer: 2, explain: '"let the front desk know one day in advance".' },
      { q: 'What is said about parking?', options: ['It is free', 'It costs a small fee', 'It is not available', 'It must be booked'], answer: 0, explain: '"Free parking is available for all guests."' },
    ],
  },
];

const VOCAB_SETS = [
  {
    id: 'work', title: 'Công việc văn phòng', icon: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>', color: 'blue',
    words: [
      { w: 'colleague', ipa: '/ˈkɒl.iːɡ/', t: 'n', m: 'đồng nghiệp', ex: 'My colleagues are very friendly.' },
      { w: 'deadline', ipa: '/ˈded.laɪn/', t: 'n', m: 'hạn chót', ex: 'The deadline for the report is Friday.' },
      { w: 'schedule', ipa: '/ˈʃedʒ.uːl/', t: 'n, v', m: 'lịch trình; lên lịch', ex: 'Let\'s schedule a meeting for Monday.' },
      { w: 'promote', ipa: '/prəˈməʊt/', t: 'v', m: 'thăng chức; quảng bá', ex: 'She was promoted to manager.' },
      { w: 'resign', ipa: '/rɪˈzaɪn/', t: 'v', m: 'từ chức, nghỉ việc', ex: 'He resigned from his job last month.' },
      { w: 'salary', ipa: '/ˈsæl.ər.i/', t: 'n', m: 'lương', ex: 'The salary is paid monthly.' },
      { w: 'attend', ipa: '/əˈtend/', t: 'v', m: 'tham dự', ex: 'All staff must attend the training.' },
      { w: 'submit', ipa: '/səbˈmɪt/', t: 'v', m: 'nộp', ex: 'Please submit your application online.' },
    ],
  },
  {
    id: 'travel', title: 'Du lịch', icon: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>', color: 'mint',
    words: [
      { w: 'itinerary', ipa: '/aɪˈtɪn.ər.ər.i/', t: 'n', m: 'lịch trình chuyến đi', ex: 'Our itinerary includes three cities.' },
      { w: 'luggage', ipa: '/ˈlʌɡ.ɪdʒ/', t: 'n', m: 'hành lý', ex: 'Don\'t leave your luggage unattended.' },
      { w: 'destination', ipa: '/ˌdes.tɪˈneɪ.ʃən/', t: 'n', m: 'điểm đến', ex: 'Da Nang is a popular destination.' },
      { w: 'reservation', ipa: '/ˌrez.əˈveɪ.ʃən/', t: 'n', m: 'sự đặt chỗ', ex: 'I have a reservation for two nights.' },
      { w: 'departure', ipa: '/dɪˈpɑː.tʃər/', t: 'n', m: 'sự khởi hành', ex: 'The departure time is 7 a.m.' },
      { w: 'souvenir', ipa: '/ˌsuː.vənˈɪər/', t: 'n', m: 'quà lưu niệm', ex: 'I bought a souvenir for my mom.' },
      { w: 'sightseeing', ipa: '/ˈsaɪtˌsiː.ɪŋ/', t: 'n', m: 'tham quan', ex: 'We went sightseeing in Hoi An.' },
      { w: 'passport', ipa: '/ˈpɑːs.pɔːt/', t: 'n', m: 'hộ chiếu', ex: 'Remember to bring your passport.' },
    ],
  },
  {
    id: 'family', title: 'Gia đình & cuộc sống', icon: '<path d="M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6"/>', color: 'peach',
    words: [
      { w: 'sibling', ipa: '/ˈsɪb.lɪŋ/', t: 'n', m: 'anh chị em ruột', ex: 'I have two siblings.' },
      { w: 'relative', ipa: '/ˈrel.ə.tɪv/', t: 'n', m: 'họ hàng', ex: 'We visit our relatives at Tet.' },
      { w: 'raise', ipa: '/reɪz/', t: 'v', m: 'nuôi nấng', ex: 'She was raised by her grandparents.' },
      { w: 'household', ipa: '/ˈhaʊs.həʊld/', t: 'n', m: 'hộ gia đình', ex: 'Household chores are shared.' },
      { w: 'chore', ipa: '/tʃɔːr/', t: 'n', m: 'việc nhà', ex: 'Washing dishes is my daily chore.' },
      { w: 'neighbor', ipa: '/ˈneɪ.bər/', t: 'n', m: 'hàng xóm', ex: 'Our neighbors are very kind.' },
      { w: 'grocery', ipa: '/ˈɡrəʊ.sər.i/', t: 'n', m: 'thực phẩm, tạp hóa', ex: 'I do the grocery shopping on Sundays.' },
      { w: 'get along', ipa: '/ɡet əˈlɒŋ/', t: 'phr v', m: 'hòa hợp', ex: 'I get along well with my sister.' },
    ],
  },
];

const Store = {
  _get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  _set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },

  customExams() { return this._get('mne_custom_exams', []); },
  allExams() { return [...this.customExams(), ...DEFAULT_EXAMS]; },
  getExam(id) { return this.allExams().find(e => e.id === id); },
  saveExam(exam) {
    const list = this.customExams().filter(e => e.id !== exam.id);
    list.unshift(exam);
    this._set('mne_custom_exams', list);
  },
  deleteExam(id) { this._set('mne_custom_exams', this.customExams().filter(e => e.id !== id)); },

  results() { return this._get('mne_results', []); },
  addResult(r) { const l = this.results(); l.unshift(r); this._set('mne_results', l.slice(0, 200)); },

  known() { return this._get('mne_known_words', {}); },
  setKnown(word, v) { const k = this.known(); if (v) k[word] = 1; else delete k[word]; this._set('mne_known_words', k); },
};

const COVER = {
  mint: 'from-[#E4F6DD] to-[#CBEBC0]',
  blue: 'from-[#E2F1FF] to-[#BFDDFB]',
  peach: 'from-[#FDE8D8] to-[#F9CFAF]',
  cream: 'from-[#FFF6DD] to-[#FBE6A8]',
};
// ---- Ảnh minh họa (Unsplash, miễn phí bản quyền thương mại) ----
// Muốn dùng ảnh riêng: đổi URL thành "assets/img/ten-anh.jpg"
const UNSPLASH = id => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&crop=faces&q=80`;
const IMG = {
  womanHeadphones: UNSPLASH('1758612214844-8e3a0ff255c3'),
  girlWriting: UNSPLASH('1514369118554-e20d93546b30'),
  manDenim: UNSPLASH('1544168190-79c17527004f'),
  womanLaptop: UNSPLASH('1713946598521-3a196fed3643'),
  kidTablet: UNSPLASH('1704748082631-84621da1dc59'),
  kidSmile: UNSPLASH('1704748082614-8163a88e56b8'),
  manHeadphones: UNSPLASH('1513258496099-48168024aec0'),
  manLaptop: UNSPLASH('1758874573194-a98be0ed3ff5'),
  teacherKids: UNSPLASH('1761208662734-fb46f1398551'),
  kidsCraft: UNSPLASH('1588072432904-843af37f03ed'),
  deskStudy: UNSPLASH('1728455635901-bb16530faf40'),
  classroom: UNSPLASH('1588075592446-265fd1e6e76f'),
};
const img = (key, w = 600) => (IMG[key] || key) + (String(IMG[key] || key).includes('?') ? '&' : '?') + 'w=' + w;
const COVER_IMG = { blue: 'manHeadphones', mint: 'girlWriting', peach: 'womanLaptop', cream: 'deskStudy' };
const SKILL_BAND = { Grammar: 'bg-[#2F7D4F]', Reading: 'bg-brand', Listening: 'bg-[#3B5BCC]', Vocabulary: 'bg-[#B5651D]', Writing: 'bg-[#7A3FB0]' };

// Thẻ đề thi dùng ở Trang chủ và Phòng thi
function examCard(e) {
  return `
  <article class="group bg-white rounded-lg border border-gray-200 hover:border-brand hover:shadow-md transition flex flex-col overflow-hidden">
    <div class="relative h-[130px] overflow-hidden">
      <img src="${img(e.img || COVER_IMG[e.cover] || 'manHeadphones', 500)}" alt="" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
      <span class="absolute top-0 right-0 bg-white text-brand text-[11px] font-extrabold rounded-bl-md px-2 py-1">Ms.Nhung · ${e.skill}</span>
      <span class="absolute bottom-0 inset-x-0 ${SKILL_BAND[e.skill] || 'bg-brand'} text-white text-center text-[14px] font-extrabold tracking-wider py-1">ĐỀ THI THỬ</span>
    </div>
    <div class="p-4 flex-1 flex flex-col">
      <h3 class="text-[17px] font-bold leading-snug text-brand-ink line-clamp-2 min-h-[46px]">${e.title}</h3>
      <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-body">
        <span class="inline-flex items-center gap-1"><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${e.minutes} phút</span>
        <span class="inline-flex items-center gap-1"><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01"/></svg>${e.questions.length} câu hỏi</span>
      </div>
      ${e.attempts ? `<p class="mt-1.5 text-[13px] text-body inline-flex items-center gap-1"><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>${e.attempts.toLocaleString('vi-VN')} học viên đã làm</p>` : ''}
      <div class="mt-3 flex gap-2"><span class="inline-block bg-brand-sky text-brand text-[11px] font-semibold rounded px-2 py-1">${e.skill}</span>${e.level ? `<span class="inline-block bg-gray-100 text-body text-[11px] font-semibold rounded px-2 py-1">${e.level}</span>` : ''}</div>
      <a href="lam-bai.html?id=${encodeURIComponent(e.id)}" class="mt-auto pt-4 text-[15px] font-bold text-brand inline-flex items-center gap-1 group-hover:gap-2 transition-all">Vào thi ngay <span>›</span></a>
    </div>
  </article>`;
}

// Icon nét mảnh dùng chung
const svgIcon = (paths, cls = 'w-5 h-5') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
