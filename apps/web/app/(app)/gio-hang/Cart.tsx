'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { count, EMPTY, toggle, useCart, type Cart } from '@/lib/cart';
import { vnd } from '@/lib/shop';

const main =
  'inline-flex min-h-12 w-full items-center justify-center rounded-md bg-brand px-6 text-[15px] font-bold text-white hover:bg-brand-dark disabled:opacity-50';

const toBody = (c: Cart): Schemas['Cart'] => ({
  exam_ids: c.examIds,
  bundle_ids: c.bundleIds,
  coupon: c.coupon,
});

export function CartView({ shop }: { shop: Schemas['ShopWindow'] }) {
  const router = useRouter();
  const [cart, setCart] = useCart();
  const [quote, setQuote] = useState<Schemas['Quote'] | null>(null);
  const [guest, setGuest] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const empty = count(cart) === 0;

  useEffect(() => {
    if (count(cart) === 0) return;
    let current = true; // an answer for an older cart is ignored
    browserApi
      .POST('/v1/shop/quote', { body: toBody(cart) })
      .then(({ data, error, response }) => {
        if (!current) return;
        if (response.status === 401) return setGuest(true);
        if (!data) return setError(errorText(error));
        setError('');
        setQuote(data);
        if (data.dropped.length > 0) {
          setNotice([...new Set(data.dropped.map((d) => d.reason))].join(' '));
          const gone = (kind: string) =>
            data.dropped.filter((d) => d.kind === kind).map((d) => d.id);
          setCart({
            ...cart,
            examIds: cart.examIds.filter((id) => !gone('exam').includes(id)),
            bundleIds: cart.bundleIds.filter((id) => !gone('bundle').includes(id)),
          });
        }
      })
      .catch(() => current && setError('Không kết nối được máy chủ, bạn tải lại trang nhé.'));
    return () => {
      current = false;
    };
  }, [cart, setCart]);

  async function order() {
    setBusy(true);
    setError('');
    const res = await browserApi.POST('/v1/orders', { body: toBody(cart) }).catch(() => null);
    if (!res?.data) {
      setBusy(false);
      return setError(res ? errorText(res.error) : 'Không kết nối được máy chủ, bạn thử lại nhé.');
    }
    router.push(`/don-hang/${res.data.code}`);
    setCart(EMPTY); // only now: a failed order keeps the cart
  }

  const notices = (
    <>
      {notice && (
        <p
          role="status"
          className="mt-5 rounded-lg bg-tint-cream px-4 py-3 text-[15px] text-tint-cream-ink"
        >
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-5 text-[15px] font-bold text-danger">
          {error}
        </p>
      )}
    </>
  );

  if (busy && empty) return <p className="mt-6 text-body">Đang mở đơn hàng…</p>;
  if (empty)
    return (
      <>
        {notices}
        <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-8 text-center">
          <p className="font-bold text-brand-ink">Giỏ hàng đang trống.</p>
          <Link href="/de-chon-loc" className={`${main} mt-6 sm:w-auto`}>
            Xem đề chọn lọc
          </Link>
        </div>
      </>
    );

  // Visitors have no quote yet: show the shop's own prices until they sign in.
  const lines: Schemas['OrderLine'][] | undefined = guest
    ? shop.exams
        .filter((e) => cart.examIds.includes(e.id))
        .map((e) => ({ kind: 'exam', id: e.id, title: e.title, price_vnd: e.price_vnd }))
    : quote?.lines;
  if (!lines)
    return error ? notices : <div className="mt-6 h-60 rounded-2xl bg-gray-100 animate-pulse" />;
  const total = guest ? lines.reduce((n, l) => n + l.price_vnd, 0) : quote!.total_vnd;

  return (
    <>
      {notices}
      <ul className="mt-6 divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
        {lines.map((l) => (
          <li key={`${l.kind}${l.id}`} className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1 text-[15px] font-bold text-brand-ink wrap-anywhere">
              {l.title}
            </span>
            <span className="shrink-0 text-[15px] tabular-nums text-brand-ink">
              {vnd(l.price_vnd)}
            </span>
            <button
              type="button"
              aria-label={`Bỏ ${l.title} khỏi giỏ`}
              onClick={() =>
                setCart(toggle(cart, l.kind === 'exam' ? 'examIds' : 'bundleIds', l.id))
              }
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-gray-500 hover:bg-danger/10 hover:text-danger"
            >
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-5 flex items-baseline justify-between text-brand-ink">
        <span className="font-bold">Tổng cộng</span>
        <span className="text-[24px] font-extrabold tabular-nums">{vnd(total)}</span>
      </p>
      <div className="mt-5">
        {guest ? (
          <Link href="/dang-nhap?next=/gio-hang" className={main}>
            Đăng nhập để thanh toán
          </Link>
        ) : (
          <button
            type="button"
            disabled={busy || !shop.enabled || lines.length === 0}
            onClick={order}
            className={main}
          >
            {busy ? 'Đang tạo đơn…' : shop.enabled ? 'Thanh toán bằng chuyển khoản' : 'Sắp mở bán'}
          </button>
        )}
      </div>
      <p className="mt-3 text-center text-[14px] text-body">
        Đặt mua là bạn đồng ý với{' '}
        <Link href="/chinh-sach-thanh-toan-hoan-tien" className="text-brand underline">
          chính sách thanh toán & hoàn tiền
        </Link>
        .
      </p>
    </>
  );
}
