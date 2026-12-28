'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { orderState, vnd } from '@/lib/shop';
import { area, card, danger, field, primary, rowBtn, useConfirm } from '../ui';

/** Fired after a transfer is settled so AdminShell refreshes its count. */
export const TRANSFERS_CHANGED = 'bank-transfers-changed';

type StaffOrder = Schemas['StaffOrder'];
type Transfer = Schemas['BankTransaction'];

const REASON: Record<Transfer['reason'], string> = {
  '': '',
  no_order: 'Nội dung không có mã đơn nào.',
  amount: 'Số tiền không khớp với đơn.',
  order_closed: 'Đơn đã trả tiền hoặc đã hoàn tiền từ trước.',
  already_owned: 'Học sinh đã có sẵn các đề trong đơn.',
  exam_deleted: 'Đơn có đề đã bị xóa.',
};
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN');

export function Orders() {
  const [tab, setTab] = useState<'review' | 'orders'>('review');
  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <h1 className="text-[26px] font-extrabold text-brand-ink">Đơn hàng</h1>
      <p className="mt-1 text-[14px] text-body">
        Tiền vào đúng số tiền và mã đơn thì đề tự mở. Cô chỉ cần xem các khoản chưa khớp.
      </p>
      <div role="tablist" className="mt-6 flex flex-wrap gap-2">
        {(
          [
            ['review', 'Cần xử lý'],
            ['orders', 'Tất cả đơn'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-11 px-5 rounded-full text-[14px] font-bold ${tab === key ? 'bg-brand text-white' : 'bg-white text-brand-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'review' ? <Transfers /> : <OrderTable />}
    </main>
  );
}

/** What a dialog's fields hold. The dialog keeps the markup it was opened with, so they are uncontrolled. */
type Draft = { note: string; code: string };

function NoteField({ draft, placeholder }: { draft: Draft; placeholder: string }) {
  return (
    <label className="mt-4 block">
      <span className="text-[13px] font-bold text-brand-ink">Ghi chú *</span>
      <textarea
        rows={2}
        maxLength={500}
        placeholder={placeholder}
        onChange={(e) => Object.assign(draft, { note: e.target.value })}
        className={`${area} mt-1`}
      />
    </label>
  );
}

function List({
  loading,
  error,
  empty,
  children,
}: {
  loading: boolean;
  error: string;
  empty: string;
  children: ReactNode[];
}) {
  if (error)
    return (
      <p role="alert" className="mt-6 text-[14px] font-bold text-danger">
        {error}
      </p>
    );
  if (loading) return <div className="mt-6 h-40 rounded-2xl bg-white/70 animate-pulse" />;
  if (children.length === 0) return <p className="mt-6 text-body">{empty}</p>;
  return <ul className="mt-6 space-y-4">{children}</ul>;
}

function Transfers() {
  const [rows, setRows] = useState<Transfer[] | null>(null);
  const [error, setError] = useState('');
  const { ask, dialog } = useConfirm();

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/bank-transactions', { params: { query: { status: 'review' } } })
        .then(({ data, error }) => (data ? setRows(data) : setError(errorText(error))))
        .catch(() => setError('Không tải được giao dịch, cô tải lại trang nhé.')),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  function resolve(t: Transfer, open: boolean) {
    const draft: Draft = { note: '', code: t.order_code ?? '' };
    ask({
      title: open ? `Mở đơn bằng ${vnd(t.amount_vnd)} này?` : 'Đánh dấu đã xử lý?',
      tone: 'primary',
      action: open ? 'Mở đơn' : 'Đã xử lý',
      body: (
        <>
          {open
            ? 'Đơn sẽ thành đã thanh toán và học sinh vào làm đề được ngay, kể cả khi số tiền khác giá đơn.'
            : 'Dùng khi cô đã chuyển trả tiền, hoặc khoản này không phải tiền mua đề. Trang web không tự chuyển tiền.'}
          {open && (
            <label className="mt-4 block">
              <span className="text-[13px] font-bold text-brand-ink">Mã đơn *</span>
              <input
                defaultValue={draft.code}
                autoComplete="off"
                placeholder="MN…"
                onChange={(e) => Object.assign(draft, { code: e.target.value })}
                className={`${field} mt-1 w-full uppercase placeholder:normal-case`}
              />
            </label>
          )}
          <NoteField
            draft={draft}
            placeholder={open ? 'VD: học sinh quên ghi mã đơn' : 'VD: đã chuyển trả ngày…'}
          />
        </>
      ),
      run: async () => {
        if (open && !draft.code.trim()) return 'Cô nhập mã đơn nhé.';
        const { error } = await browserApi.POST('/v1/manage/bank-transactions/{id}/resolve', {
          params: { path: { id: t.id } },
          body: { note: draft.note, order_code: open ? draft.code : '' },
        });
        if (error) return errorText(error);
        window.dispatchEvent(new Event(TRANSFERS_CHANGED));
        await load();
      },
    });
  }

  return (
    <>
      <List loading={!rows} error={error} empty="Không có khoản tiền nào cần xử lý.">
        {(rows ?? []).map((t) => (
          <li key={t.id} className={`${card} p-5`}>
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <b className="text-[20px] tabular-nums text-brand-ink">{vnd(t.amount_vnd)}</b>
              <span className="text-[13px] text-body">{t.bank_time || when(t.received_at)}</span>
            </p>
            <p className="mt-1 text-[14px] font-bold text-danger">{REASON[t.reason]}</p>
            <p className="mt-2 text-[14px] text-body wrap-anywhere">
              Nội dung: {t.content || '(trống)'}
              {t.order_code && (
                <>
                  <br />
                  Đơn: <b className="text-brand-ink">{t.order_code}</b>
                </>
              )}
              {t.reference && (
                <>
                  <br />
                  Mã giao dịch: {t.reference}
                </>
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => resolve(t, true)} className={primary}>
                Gắn vào đơn
              </button>
              <button type="button" onClick={() => resolve(t, false)} className={rowBtn}>
                Đánh dấu đã xử lý
              </button>
            </div>
          </li>
        ))}
      </List>
      {dialog}
    </>
  );
}

function OrderTable() {
  const [rows, setRows] = useState<StaffOrder[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | StaffOrder['status']>('');
  const { ask, dialog } = useConfirm();

  // Only the latest load may set the list: answers can arrive out of order while typing.
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    return browserApi
      .GET('/v1/manage/orders', { params: { query: { q, status: status || undefined } } })
      .then(({ data, error }) => {
        if (n !== latest.current) return;
        setError(data ? '' : errorText(error));
        if (data) setRows(data);
      })
      .catch(
        () => n === latest.current && setError('Không tải được đơn hàng, cô tải lại trang nhé.'),
      );
  }, [q, status]);
  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  function change(o: StaffOrder, action: 'confirm' | 'refund') {
    const draft: Draft = { note: '', code: o.code };
    const confirm = action === 'confirm';
    ask({
      title: confirm ? `Đã nhận tiền đơn ${o.code}?` : `Đã hoàn tiền đơn ${o.code}?`,
      tone: confirm ? 'primary' : 'danger',
      action: confirm ? 'Đã nhận tiền, mở đề' : 'Đã hoàn, khóa đề',
      body: (
        <>
          {confirm
            ? `Chỉ bấm khi cô đã thấy ${vnd(o.total_vnd)} trong tài khoản. ${o.buyer_name} sẽ vào làm đề được ngay.`
            : `Cô chuyển trả ${vnd(o.total_vnd)} cho ${o.buyer_name} trước rồi mới bấm. Trang web không tự chuyển tiền, chỉ khóa đề lại.`}
          <NoteField
            draft={draft}
            placeholder={confirm ? 'VD: đã đối chiếu sao kê' : 'VD: mua nhầm, đã trả ngày…'}
          />
        </>
      ),
      run: async () => {
        const { error } = await browserApi.POST(`/v1/manage/orders/{code}/${action}`, {
          params: { path: { code: o.code } },
          body: { note: draft.note },
        });
        if (error) return errorText(error);
        await load();
      },
    });
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm mã đơn hoặc email"
          aria-label="Tìm mã đơn hoặc email"
          className={`${field} min-w-[200px] flex-1`}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          aria-label="Lọc theo trạng thái"
          className={`${field} max-sm:w-full`}
        >
          <option value="">Mọi trạng thái</option>
          <option value="pending">Chờ thanh toán</option>
          <option value="paid">Đã thanh toán</option>
          <option value="refunded">Đã hoàn tiền</option>
        </select>
      </div>
      <List loading={!rows} error={error} empty="Không có đơn nào khớp.">
        {(rows ?? []).map((o) => {
          const state = orderState(o);
          return (
            <li key={o.code} className={`${card} p-5`}>
              <div className="flex flex-wrap items-center gap-3">
                <b className="text-[16px] text-brand-ink">{o.code}</b>
                <span className={`rounded-full px-3 py-1 text-[12px] font-bold ${state.cls}`}>
                  {state.label}
                </span>
                <b className="ml-auto text-[17px] tabular-nums text-brand-ink">
                  {vnd(o.total_vnd)}
                </b>
              </div>
              <p className="mt-2 text-[14px] text-body wrap-anywhere">
                <b className="text-brand-ink">{o.buyer_name}</b> · {o.buyer_email}
                <br />
                {o.lines.map((l) => l.title).join(' + ')}
                <br />
                Đặt lúc {when(o.created_at)}
                {o.paid_at && ` · Trả lúc ${when(o.paid_at)}`}
                {o.refunded_at && ` · Hoàn lúc ${when(o.refunded_at)}`}
              </p>
              {(o.confirmed_by || o.note) && (
                <p className="mt-2 whitespace-pre-line rounded-lg bg-brand-soft px-3 py-2 text-[14px] text-brand-ink wrap-anywhere">
                  {o.confirmed_by && <b>{o.confirmed_by}: </b>}
                  {o.note}
                </p>
              )}
              {o.status !== 'refunded' && (
                <div className="mt-4 flex">
                  {o.status === 'pending' ? (
                    <button type="button" onClick={() => change(o, 'confirm')} className={rowBtn}>
                      Xác nhận đã nhận tiền
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => change(o, 'refund')}
                      className={`${danger} ml-auto`}
                    >
                      Đã hoàn tiền
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </List>
      {dialog}
    </>
  );
}
