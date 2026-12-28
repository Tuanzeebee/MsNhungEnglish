'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SKILL_BAND } from '@/components/ExamCard';
import { Icon } from '@/components/Icon';
import { browserApi, type Schemas } from '@/lib/api';
import { toggle, useCart } from '@/lib/cart';
import { COVER_IMG, IMG } from '@/lib/images';
import { vnd, type ShopExam } from '@/lib/shop';

const button =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-4 text-[14px] font-bold';

export function Shop({ shop }: { shop: Schemas['ShopWindow'] }) {
  const [cart, setCart] = useCart();
  const [owned, setOwned] = useState<number[]>([]);

  useEffect(() => {
    browserApi
      .GET('/v1/me/purchases')
      .then(({ data }) => setOwned((data ?? []).map((e) => e.id)))
      .catch(() => {});
  }, []);

  if (shop.exams.length === 0)
    return (
      <p className="py-10 text-center text-body">
        Cô đang chuẩn bị đề. Trong lúc chờ, bạn luyện{' '}
        <Link href="/phong-thi" className="font-bold text-brand underline">
          đề miễn phí
        </Link>{' '}
        nhé.
      </p>
    );

  const action = (e: ShopExam) => {
    if (owned.includes(e.id))
      return (
        <Link href={`/lam-bai/${e.id}`} className={`${button} bg-brand-sky text-brand`}>
          Đã mua · Vào làm bài
        </Link>
      );
    if (!shop.enabled)
      return (
        <button type="button" disabled className={`${button} bg-gray-100 text-body`}>
          Sắp mở bán
        </button>
      );
    const inCart = cart.examIds.includes(e.id);
    return (
      <button
        type="button"
        aria-pressed={inCart}
        aria-label={`${inCart ? 'Bỏ khỏi giỏ' : 'Thêm vào giỏ'}: ${e.title}`}
        onClick={() => setCart(toggle(cart, 'examIds', e.id))}
        className={`${button} ${inCart ? 'border border-brand bg-white text-brand' : 'bg-brand text-white hover:bg-brand-dark'}`}
      >
        <Icon name={inCart ? 'check' : 'cart'} /> {inCart ? 'Đã thêm · Bỏ' : 'Thêm vào giỏ'}
      </button>
    );
  };

  return (
    <>
      {!shop.enabled && (
        <p className="mb-6 rounded-lg bg-tint-cream px-4 py-3 text-center text-[14px] font-semibold text-tint-cream-ink">
          Cửa hàng sắp mở bán, bạn xem trước danh sách đề nhé.
        </p>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shop.exams.map((e) => (
          <li
            key={e.id}
            className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white"
          >
            <div className="relative h-[130px]">
              <Image
                src={IMG[COVER_IMG[e.cover] ?? 'manHeadphones']}
                alt=""
                fill
                sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
                className="object-cover"
              />
              <span
                className={`absolute inset-x-0 bottom-0 py-1 text-center text-[14px] font-extrabold tracking-wider text-white ${SKILL_BAND[e.skill] ?? 'bg-brand'}`}
              >
                {e.skill} · {e.level}
              </span>
            </div>
            <div className="flex flex-1 flex-col p-4">
              <h2 className="text-[17px] font-bold leading-snug text-brand-ink wrap-anywhere">
                {e.title}
              </h2>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-body">
                <span className="inline-flex items-center gap-1">
                  <Icon name="clock" className="h-3.5 w-3.5" /> {e.minutes} phút
                </span>
                <span className="inline-flex items-center gap-1">
                  <Icon name="help" className="h-3.5 w-3.5" /> {e.question_count} câu hỏi
                </span>
                {e.has_pdf && (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="doc" className="h-3.5 w-3.5" /> Có file PDF
                  </span>
                )}
              </p>
              {e.sale_blurb && (
                <p className="mt-3 whitespace-pre-line text-[14px] leading-6 text-body wrap-anywhere">
                  {e.sale_blurb}
                </p>
              )}
              <div className="mt-auto pt-4">
                <p className="mb-3 text-[22px] font-extrabold text-brand">{vnd(e.price_vnd)}</p>
                {action(e)}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
