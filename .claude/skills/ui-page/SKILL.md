---
name: ui-page
description: Use when creating a new web page or porting a page/section from legacy-html into apps/web (layout, components, styling, responsive checks). Keeps the approved IIG-style look.
---

# Build or port a web page

1. **Read the source:** open the matching `legacy-html/*.html` (and `legacy-html/assets/js/*.js` for data and markup built in JS). Note its sections, classes and copy. Never edit legacy-html.
2. **Place the route:** public pages go in `apps/web/app/(site)/<slug>/page.tsx` (Vietnamese slug, no diacritics). Full-screen flows (exam taking) go outside `(site)`.
3. **Server first:** make the page a server component that fetches through `serverApi()` and exports `metadata` (title `<Tên trang> - Ms.Nhung English`, description). Put interactivity in small `'use client'` components.
4. **Copy the markup faithfully:** keep the legacy Tailwind classes. Use tokens only (`bg-brand`, `text-brand-ink`, `bg-brand-soft`, `bg-brand-sky`, `text-brand-accent`, `bg-tint-*`, `text-body`, `max-w-site`). No raw hex, except gradients that legacy also hard-codes.
5. **Reuse the signature pieces:**
   - `<SectionTitle>` (with `.title-spark` star) for every section heading: `text-[30px] sm:text-[38px] font-extrabold text-brand-ink`.
   - `.squiggle` underline for highlighted words.
   - `<ExamCard>` with the colored "ĐỀ THI THỬ" band (`SKILL_BAND` colors) for any exam listing.
   - Section rhythm `px-4 py-14 md:py-20`, alternating `bg-white` / `bg-brand-soft`.
6. **Content:** center info comes from `lib/site.ts`, images from `lib/images.ts` (`next/image`, `sizes` set). Don't invent testimonials, scores or teacher credentials; keep `[...]` placeholders.
7. **Accessibility:** use one `<h1>` per page, `alt` on content images (`alt=""` for decorative ones), labelled form fields, and visible focus.
8. **Check both sizes:** run `pnpm --filter web screenshot` (Playwright, 390px and 1440px) and compare against the legacy page side by side. Also run `pnpm --filter web lint && pnpm --filter web typecheck`.
