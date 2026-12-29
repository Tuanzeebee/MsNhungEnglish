'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type ExamSummary } from '@/lib/api';

const input =
  'w-full h-11 rounded-md border border-gray-300 px-3 text-[15px] focus:outline-none focus:border-brand';

// Placement-test form: saves the lead (POST /v1/leads), then opens the chosen exam.
export function LeadForm({ exams }: { exams: ExamSummary[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const examId = Number(f.get('exam'));
    setSending(true);
    setError('');
    const { error } = await browserApi.POST('/v1/leads', {
      body: {
        name: String(f.get('name')),
        phone: String(f.get('phone')),
        email: String(f.get('email') || '') || null,
        goal: String(f.get('goal') || '') || null,
        exam_id: examId || null,
        consent: f.get('consent') === 'on',
      },
    });
    setSending(false);
    if (error) return setError(errorMessage(error));
    router.push(`/lam-bai/${examId}`);
  }

  return (
    <form onSubmit={onSubmit} className="mt-7 space-y-4 max-w-[400px]">
      <input required name="name" placeholder="Họ và tên" className={input} />
      <input
        required
        name="phone"
        type="tel"
        pattern="[0-9 +]{9,13}"
        placeholder="Số điện thoại (để cô liên hệ tư vấn)"
        className={input}
      />
      <input name="email" type="email" placeholder="Email" className={input} />
      <select required name="exam" className={`${input} bg-white`} defaultValue="">
        <option value="">Chọn bài kiểm tra</option>
        {exams.map((e) => (
          <option key={e.id} value={e.id}>
            {e.title}
          </option>
        ))}
      </select>
      <input
        name="goal"
        placeholder="Mục tiêu (VD: giao tiếp đi làm, TOEIC 650...)"
        className={input}
      />
      <label className="flex gap-2 text-[13px] text-body">
        <input required name="consent" type="checkbox" className="mt-0.5 shrink-0 accent-brand" />
        <span>
          Tôi đồng ý để Ms.Nhung English dùng thông tin trên để tư vấn học tập, theo{' '}
          <Link href="/chinh-sach-bao-mat" className="text-brand underline">
            Chính sách bảo mật
          </Link>
          .
        </span>
      </label>
      {error && (
        <p role="alert" className="text-[14px] font-semibold text-red-600">
          {error}
        </p>
      )}
      <div className="text-center">
        <button
          disabled={sending}
          className="h-11 px-6 rounded-md bg-brand text-white font-bold text-[15px] hover:bg-brand-dark disabled:opacity-60"
        >
          {sending ? 'Đang gửi...' : 'Kiểm tra ngay'}
        </button>
      </div>
    </form>
  );
}
