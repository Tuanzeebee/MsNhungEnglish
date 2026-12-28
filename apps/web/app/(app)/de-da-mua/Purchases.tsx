'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { browserApi, type Schemas } from '@/lib/api';
import { orderState, vnd, type Order } from '@/lib/shop';

const button =
  'inline-flex min-h-11 items-center justify-center rounded-md bg-brand px-5 text-[14px] font-bold text-white hover:bg-brand-dark';

/** The student's bought exams, and every order they made. */
export function Purchases() {
  const [exams, setExams] = useState<Schemas['Purchase'][] | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [problem, setProblem] = useState<'' | 'guest' | 'offline'>('');

  useEffect(() => {
    Promise.all([browserApi.GET('/v1/me/purchases'), browserApi.GET('/v1/me/orders')])
      .then(([p, o]) => {
        if (p.response.status === 401) return setProblem('guest');
        if (!p.data || !o.data) return setProblem('offline');
        setExams(p.data);
        setOrders(o.data);
      })
      .catch(() => setProblem('offline'));
  }, []);

  if (problem === 'guest')
    return (
      <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-8 text-center">
        <p className="font-bold text-brand-ink">Đăng nhập để xem đề bạn đã mua.</p>
        <Link href="/dang-nhap?next=/de-da-mua" className={`${button} mt-6`}>
          Đăng nhập
        </Link>
      </div>
    );
  if (problem)
    return (
      <p role="alert" className="mt-6 font-bold text-danger">
        Không tải được danh sách, bạn tải lại trang nhé.
      </p>
    );
  if (!exams) return <div className="mt-6 h-40 rounded-2xl bg-gray-100 animate-pulse" />;

  return (
    <>
      {exams.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-8 text-center">
          <p className="font-bold text-brand-ink">Bạn chưa mua đề nào.</p>
          <Link href="/de-chon-loc" className={`${button} mt-6`}>
            Xem đề chọn lọc
          </Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {exams.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-4"
            >
              <div className="min-w-[180px] flex-1">
                <h2 className="text-[16px] font-bold text-brand-ink wrap-anywhere">{e.title}</h2>
                <p className="mt-1 text-[13px] text-body">
                  {e.skill} · {e.question_count} câu · {e.minutes} phút
                </p>
              </div>
              <Link href={`/lam-bai/${e.id}`} className={button}>
                Vào làm bài
              </Link>
            </li>
          ))}
        </ul>
      )}

      {orders.length > 0 && (
        <>
          <h2 className="mt-10 text-[20px] font-extrabold text-brand-ink">Đơn hàng</h2>
          <ul className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
            {orders.map((o) => {
              const state = orderState(o);
              return (
                <li key={o.code}>
                  <Link
                    href={`/don-hang/${o.code}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 text-[14px] hover:bg-brand-soft"
                  >
                    <b className="text-brand">{o.code}</b>
                    <span className="text-body">
                      {new Date(o.created_at).toLocaleDateString('vi-VN')}
                    </span>
                    <span className={`rounded-full px-3 py-0.5 text-[12px] font-bold ${state.cls}`}>
                      {state.label}
                    </span>
                    <span className="ml-auto font-bold tabular-nums text-brand-ink">
                      {vnd(o.total_vnd)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
