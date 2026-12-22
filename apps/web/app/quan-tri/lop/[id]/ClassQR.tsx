'use client';

import { QRCodeCanvas } from 'qrcode.react';
import { useRef, useState } from 'react';
import { Modal } from '@/components/Modal';
import { primary } from '../styles';

/** The class link as a QR code: click to show it big on the projector, or save it as a picture to print or send. */
export function ClassQR({
  link,
  code,
  className,
}: {
  link: string;
  code: string;
  className: string;
}) {
  const [big, setBig] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  function download() {
    const a = document.createElement('a');
    a.href = canvas.current?.toDataURL('image/png') ?? '';
    a.download = `ma-qr-lop-${code}.png`;
    a.click();
  }

  return (
    <>
      <button
        onClick={() => setBig(true)}
        className="shrink-0 rounded-xl border border-gray-200 p-2 text-center text-[13px] font-bold text-brand hover:bg-brand-soft"
      >
        {/* 1024 px in the file, shown small. The margin is part of the code: scanners need it. */}
        <QRCodeCanvas
          value={link}
          size={1024}
          marginSize={4}
          style={{ width: 128, height: 128 }}
          title={`Mã QR vào lớp ${className}`}
        />
        Phóng to mã QR
      </button>
      {big && (
        <Modal title={className} onClose={() => setBig(false)}>
          <div className="mt-3 text-center">
            <p className="text-[15px] text-body">
              Mở camera điện thoại hoặc Zalo, quét để vào lớp.
            </p>
            <QRCodeCanvas
              ref={canvas}
              value={link}
              size={1024}
              marginSize={4}
              style={{ width: 'min(100%, 60vh)', height: 'auto', margin: '0 auto' }}
              title={`Mã QR vào lớp ${className}`}
            />
            <p className="text-[15px] text-body">Hoặc nhập mã lớp</p>
            <b className="text-[32px] tracking-[0.2em] text-brand-ink">{code}</b>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button onClick={download} className={primary}>
                Tải ảnh QR
              </button>
              <button
                onClick={() => setBig(false)}
                className="h-10 px-4 text-[14px] font-bold text-body"
              >
                Đóng
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
