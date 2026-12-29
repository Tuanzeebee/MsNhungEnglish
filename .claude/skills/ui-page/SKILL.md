---
name: ui-page
description: Use when creating a new web page or porting a page/section from legacy-html into apps/web (layout, components, styling, responsive checks). Keeps the approved look: legacy layout on the landing page, three themes in the web app.
---

# Build or port a web page

1. **Read the source:** open the matching `legacy-html/*.html` (and `legacy-html/assets/js/*.js` for data and markup built in JS). Note its sections, classes and copy. Never edit legacy-html.
2. **Place the route** (Vietnamese slug, no diacritics):
   - `app/(site)/<slug>`: landing, sign-in, policies. Public header and footer, Atlas colors.
   - `app/(app)/<slug>`: everything students use, guests included. Wrap the content in `<AppPage title intro>`; the menu, footer, theme and background come from the layout. New menu entries go in `components/app/AppShell.tsx`.
   - `app/quan-tri/<slug>`: teacher area, always Tide. Use the classes in `app/quan-tri/ui.tsx`.
   - Full-screen flows (exam taking) sit outside the groups, in `<ThemeRoot className="app-calm">`.
3. **Server first:** make the page a server component that fetches through `serverApi()` and exports `metadata` (title `<Tên trang> - Ms.Nhung English`, description). Put interactivity in small `'use client'` components.
4. **Copy the markup faithfully** (landing) or follow the neighbouring pages (web app). Use tokens only (`bg-brand`, `text-brand-ink`, `bg-brand-soft`, `bg-brand-sky`, `text-brand-accent`, `bg-tint-*`, `text-body`, `max-w-site`). No raw hex, except gradients that legacy also hard-codes.
   In the web app every page must work in Atlas, Orbit (dark) and Tide: `bg-white` is the theme's surface, `text-white` stays white, dark blocks use `bg-solid`, never `bg-brand-ink`.
5. **Reuse the signature pieces** (landing):
   - `<SectionTitle>` (with `.title-spark` star) for every section heading: `text-[30px] sm:text-[38px] font-extrabold text-brand-ink`.
   - `.squiggle` underline for highlighted words.
   - `<ExamCard>` with the colored "ĐỀ THI THỬ" band (`SKILL_BAND` colors) for any exam listing.
   - Section rhythm `px-4 py-14 md:py-20`, alternating `bg-white` / `bg-brand-soft`.
6. **Content:** center info comes from `lib/site.ts`, images from `lib/images.ts` (`next/image`, `sizes` set). Don't invent testimonials, scores or teacher credentials; keep `[...]` placeholders.
7. **Accessibility:** use one `<h1>` per page, `alt` on content images (`alt=""` for decorative ones), labelled form fields, and visible focus. Buttons and inputs are at least 44px high (`h-11`).
8. **Check both sizes** (390px and 1440px), and student pages in all three themes: `node apps/web/scripts/shots.mjs <prefix> student orbit /hoc` takes pictures and reports sideways scrolling, `check-contrast.mjs` finds unreadable text. Both work without Docker against `apps/web/scripts/mock-api.mjs` (see `apps/web/CLAUDE.md`). Look at the pictures. Also run `pnpm --filter web lint && pnpm --filter web typecheck`.
