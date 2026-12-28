---
name: bct-compliance
description: Use when editing the footer, company/owner info, policy pages (privacy, terms, payment & refund), the lead form consent, or anything in a payment/checkout flow — checklist for the Bộ Công Thương (online.gov.vn) e-commerce website notification.
---

# Bộ Công Thương compliance checklist

The site must be notified to Bộ Công Thương (online.gov.vn) before selling courses. Check every item that your change touches.

## Footers (`apps/web/components/Footer.tsx` on public pages, `apps/web/components/app/AppFooter.tsx` in the web app, data in `apps/web/lib/site.ts`)

Both must show the same facts: change them together.

- [ ] Legal name of the owner (hộ kinh doanh / công ty), exactly as on the business registration.
- [ ] Tax code (MST) and business registration number, with issuing authority and date.
- [ ] Address, hotline and email, matching the registration.
- [ ] Links to: Chính sách bảo mật, Điều khoản sử dụng, Chính sách thanh toán & hoàn tiền (and later Chính sách giao nhận / cung cấp dịch vụ).
- [ ] The "Đã thông báo Bộ Công Thương" logo slot. Only link the real logo **after** approval, using the link online.gov.vn issues. Never show it before.

## Policy pages (`apps/web/app/(site)/chinh-sach-*`, `dieu-khoan-su-dung`)

- [ ] Privacy: what personal data is collected (name, phone, email, learning results), why, how long it is kept, who it is shared with, and how users request deletion. Matches the Nghị định 13/2023 consent requirements.
- [ ] Terms: account rules, intellectual property of exam content, liability limits.
- [ ] Payment & refund: accepted methods (VNPay/MoMo in phase 2), when a refund is possible, processing time, contact channel.
- [ ] Content that isn't written yet stays as `[...]` placeholders. **Don't write legal text that pretends to be final**; flag it for the owner and a lawyer.

## Forms and flows

- [ ] Lead form and registration have an unticked consent checkbox linking to the privacy policy.
- [ ] Prices (phase 2) include VAT status, and course descriptions are not misleading (no guaranteed scores, no fake "đã bán" counters).
- [ ] No fabricated reviews, student results or awards (project rule).
- [ ] Payment flow (phase 2): show the order summary before paying and send a receipt email.
