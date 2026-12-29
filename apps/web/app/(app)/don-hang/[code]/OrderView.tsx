'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi } from '@/lib/api';
import { isSet, orderState, vnd, type Order } from '@/lib/shop';
import { SITE } from '@/lib/site';

const POLL_MS = 3000;
const LATE_MS = 5 * 60 * 1000;
const button =
  'inline-flex min-h-11 items-center justify-center rounded-md bg-brand px-5 text-[15px] font-bold text-white hover:bg-brand-dark';

/** One order: how to pay while it waits, the exams once it is paid. Follows the payment by itself. */
export function OrderView({ code }: { code: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState(0); // the HTTP status when there is no order to show
  const [late, setLate] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    async function load() {
      const res = await browserApi
        .GET('/v1/orders/{code}', { params: { path: { code } } })
        .catch(() => null);
      if (left) return;
      const o = res?.data;
      if (o) {
        setOrder(o);
        setLate(Date.now() - Date.parse(o.created_at) > LATE_MS);
      } else if (res) setFailed(res.response.status);
      const waiting = o ? o.status === 'pending' && !o.expired : !res || res.response.status >= 500;
      clearTimeout(timer);
      if (waiting && !document.hidden) timer = setTimeout(load, POLL_MS);
    }
    const onVisible = () => !document.hidden && load();
    load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      left = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code]);

  if (!order) {
    if (failed === 401 || failed === 404)
      return (
        <div className="mx-auto max-w-[520px] rounded-2xl border border-gray-200 bg-white p-8 text-center">
          <p className="font-bold text-brand-ink">
            {failed === 401 ? 'Đăng nhập để xem đơn hàng.' : 'Không tìm thấy đơn hàng này.'}
          </p>
          <Link
            href={
              failed === 401
                ? `/dang-nhap?next=${encodeURIComponent(`/don-hang/${code}`)}`
                : '/de-da-mua'
            }
            className={`${button} mt-6`}
          >
            {failed === 401 ? 'Đăng nhập' : 'Xem đơn của tôi'}
          </Link>
        </div>
      );
    return (
      <>
        {failed > 0 && <p className="mb-4 text-body">Máy chủ đang bận, trang sẽ tự thử lại…</p>}
        <div className="h-80 rounded-2xl bg-gray-100 animate-pulse" />
      </>
    );
  }

  const state = orderState(order);
  const pay = order.payment;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Đơn {order.code}</h1>
        <span role="status" className={`rounded-full px-3 py-1 text-[14px] font-bold ${state.cls}`}>
          {state.label}
        </span>
      </div>

      {order.status === 'paid' && (
        <div className="mt-6 rounded-2xl bg-tint-mint p-5 md:p-6">
          <p className="text-[18px] font-extrabold text-brand-ink">
            Cảm ơn bạn! Đề đã mở, vào làm bài thôi.
          </p>
          <ul className="mt-4 space-y-3">
            {order.exams.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4">
                <span className="min-w-[180px] flex-1 font-bold text-brand-ink wrap-anywhere">
                  {e.title}
                </span>
                <Link href={`/lam-bai/${e.id}`} className={button}>
                  Vào làm bài
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {order.status === 'pending' && pay && (
        <div className="mt-6 grid gap-6 rounded-2xl border border-gray-200 bg-white p-5 md:grid-cols-[280px_1fr] md:p-6">
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- made per order by the QR service */}
            <img
              src={pay.qr_url}
              alt={`Mã QR chuyển ${vnd(pay.amount_vnd)}, nội dung ${pay.content}`}
              width={280}
              height={280}
              referrerPolicy="no-referrer"
              className="mx-auto h-auto w-full max-w-[280px] bg-[white] p-2"
            />
            <p className="mt-2 text-[14px] text-body">Mở app ngân hàng và quét mã này.</p>
          </div>
          <div>
            <dl className="space-y-3">
              <Row label="Ngân hàng" value={pay.bank} />
              <Row label="Số tài khoản" value={pay.account} copy={pay.account} />
              <Row label="Chủ tài khoản" value={pay.account_name} />
              <Row label="Số tiền" value={vnd(pay.amount_vnd)} copy={String(pay.amount_vnd)} />
              <Row label="Nội dung" value={pay.content} copy={pay.content} />
            </dl>
            <p className="mt-4 rounded-lg bg-tint-cream px-4 py-3 text-[15px] font-semibold text-tint-cream-ink">
              Chuyển đúng số tiền và nội dung để đề tự mở. Trang này tự cập nhật khi tiền vào.
            </p>
            <p className="mt-3 text-[14px] text-body">
              Đơn chờ thanh toán đến {new Date(order.expires_at).toLocaleString('vi-VN')}.
            </p>
            {late && (
              <p className="mt-3 text-[15px] text-brand-ink">
                Đã chuyển mà chưa thấy mở? Gọi <b>{SITE.hotline}</b> và đọc mã đơn{' '}
                <b>{order.code}</b>.
              </p>
            )}
          </div>
        </div>
      )}
      {order.status === 'pending' && !pay && (
        <div className="mt-6 rounded-2xl bg-brand-soft p-5 text-[15px] text-brand-ink">
          <p>
            Đơn này không còn chờ thanh toán. Nếu bạn <b>đã chuyển tiền</b>, đừng đặt lại: gọi{' '}
            <b>{SITE.hotline}</b> và đọc mã đơn <b>{order.code}</b>.
          </p>
          <Link href="/de-chon-loc" className={`${button} mt-4`}>
            Chọn đề khác
          </Link>
        </div>
      )}
      {order.status === 'refunded' && (
        <p className="mt-6 rounded-2xl bg-brand-soft p-5 text-[15px] text-brand-ink">
          Đơn đã được hoàn tiền, các đề trong đơn đã khóa lại.
        </p>
      )}

      <h2 className="mt-8 text-[18px] font-extrabold text-brand-ink">Chi tiết đơn</h2>
      <ul className="mt-3 divide-y divide-gray-100 text-[15px] text-brand-ink">
        {order.lines.map((l) => (
          <li key={`${l.kind}${l.id}`} className="flex justify-between gap-4 py-3">
            <span className="min-w-0 wrap-anywhere">{l.title}</span>
            <span className="shrink-0 tabular-nums">{vnd(l.price_vnd)}</span>
          </li>
        ))}
        {order.discount_vnd > 0 && (
          <li className="flex justify-between gap-4 py-3">
            <span>Giảm giá</span>
            <span className="tabular-nums">-{vnd(order.discount_vnd)}</span>
          </li>
        )}
        <li className="flex justify-between gap-4 py-3 font-extrabold">
          <span>Tổng cộng</span>
          <span className="tabular-nums">{vnd(order.total_vnd)}</span>
        </li>
      </ul>

      {order.status === 'paid' && (
        <p className="mt-6 text-[15px] text-body">
          Cần hoàn tiền?{' '}
          {isSet(SITE.refundEmail) ? (
            <a
              href={`mailto:${SITE.refundEmail}?subject=${encodeURIComponent(`Yêu cầu hoàn tiền đơn ${order.code}`)}`}
              className="font-bold text-brand underline"
            >
              Gửi email cho trung tâm
            </a>
          ) : (
            <>
              Gọi <b>{SITE.hotline}</b> và đọc mã đơn {order.code}.
            </>
          )}{' '}
          Xem{' '}
          <Link href="/chinh-sach-thanh-toan-hoan-tien" className="text-brand underline">
            chính sách hoàn tiền
          </Link>
          .
        </p>
      )}
    </>
  );
}

function Row({ label, value, copy }: { label: string; value: string; copy?: string }) {
  const [done, setDone] = useState('');
  async function run() {
    try {
      await navigator.clipboard.writeText(copy!);
      setDone('Đã chép');
    } catch {
      setDone('Chưa chép được'); // blocked by the browser: the text is there to select
    }
    setTimeout(() => setDone(''), 2000);
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-[14px] text-body">{label}</dt>
        <dd className="text-[16px] font-bold text-brand-ink wrap-anywhere">{value}</dd>
      </div>
      {copy && (
        <button
          type="button"
          onClick={run}
          aria-label={`Sao chép ${label.toLowerCase()}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-brand/40 px-3 text-[14px] font-bold text-brand hover:bg-brand-soft"
        >
          <Icon name="copy" className="h-4 w-4" />
          <span aria-live="polite">{done || 'Sao chép'}</span>
        </button>
      )}
    </div>
  );
}
