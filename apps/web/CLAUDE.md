# apps/web — Next.js website

Next.js 16 differs from older versions. Before using an unfamiliar API, read the bundled guide under `node_modules/next/dist/docs/`. Heed deprecation notices.

## Layout (App Router)

```
app/(site)/            Public pages with the 2-row header + footer: / · /phong-thi · /tu-vung · /dang-nhap · /dang-ky · policy pages
app/lam-bai/[id]/      Exam-taking screen (own compact header, like legacy lam-bai.html)
app/ket-qua/[id]/      Result + explanations for one attempt
app/quan-tri/          Teacher area (create/edit/import exams). Teacher/admin only, noindex
app/sitemap.ts, robots.ts
components/            Shared UI (Header, Footer, ExamCard, SectionTitle, Logo, …)
lib/site.ts            THE single config for center info (hotline, email, address, company, MST, socials) + NAV
lib/images.ts          Image URLs (Unsplash placeholders, swap for real photos here)
lib/api.ts             API clients (`serverApi`, `browserApi`) + re-exported schema types
lib/data.ts            Public data for server components (getExams, getVocabSets), per request
lib/image-loader.ts    next/image loader (Unsplash CDN resizing; no sharp / optimizer)
proxy.ts               Forwards /api/* to API_INTERNAL_URL at request time (Next 16 "proxy" = old middleware)
scripts/screenshot.mjs Full-page screenshots at 390/1440px with the installed Chrome (playwright-core)
```

## Calling the API

- Always use `@msnhung/api-client` types. Never hand-write response types. After an API change run `make api-client`.
- Server components use `serverApi` (via `lib/data.ts`) for **public data only**: it calls `API_INTERNAL_URL` directly and forwards no cookies.
- Everything per-user (me, attempts, known words, admin) runs in client components with `browserApi`: same-origin `/api/v1/...`, forwarded by `proxy.ts`, so the httpOnly auth cookies stay first-party. On 401 it calls `POST /api/v1/auth/refresh` once and retries.
- After sign-in/sign-out do a full page load (`window.location`), not `router.push`: Next keeps the state of visited routes, which would still show the signed-out view.
- Public pages (home, test room, vocab) render on the server for SEO and export `metadata`.

## Cache Components (enabled in next.config.ts)

- Uncached data must sit inside `<Suspense>`: `lib/data.ts` calls `await connection()` so the build never calls the API, and the data streams in per request.
- Dynamic `params` are runtime data: `<Suspense>{params.then(({ id }) => <X id={id} />)}</Suspense>` (see `app/lam-bai/[id]/page.tsx`).
- `useSearchParams()` in a client component also needs a `<Suspense>` parent.
- `new Date()` / `Math.random()` in a server component break prerendering; cache them (`'use cache'` + `cacheLife`, see `Footer`) or move them to the client.

## Matching legacy-html (source of truth for UI)

- Port markup section by section from `legacy-html/*.html` and keep the same Tailwind classes. Tokens keep legacy names (`bg-brand`, `text-brand-ink`, `bg-brand-soft`, `bg-tint-mint`, `text-body`, `max-w-site`) via `@theme` in `app/globals.css`, generated from `packages/tokens`.
- Keep the signature details: section titles with the star decoration (`.title-spark`), `.squiggle` underline, exam cards with the colored "ĐỀ THI THỬ" band, the 2-row sticky header whose top row collapses on scroll, and the dark-ink footer with the Bộ Công Thương block.
- Font: Nunito via `next/font/google` with `subsets: ['latin', 'vietnamese']`.
- Check every page at **390px** (mobile) and **1440px** (desktop): `pnpm --filter web screenshot` (`BASE_URL=...` to target another port; from Git Bash pass page paths via PowerShell, Git Bash rewrites `/x` into Windows paths).
- No hex colors in components: add a token in `packages/tokens/tokens.js`, then `pnpm --filter @msnhung/tokens build`.
- Don't fabricate content: teachers and student achievements keep `[...]` placeholders until real data exists.

## Commands

`pnpm --filter web dev` · `pnpm --filter web lint` · `pnpm --filter web typecheck` (runs `next typegen` first, which generates `PageProps`/`LayoutProps`) · `pnpm --filter web build` · `pnpm --filter web screenshot`
