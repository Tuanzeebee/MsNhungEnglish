# apps/web — Next.js website

Next.js 16 differs from older versions. Before using an unfamiliar API, read the bundled guide under `node_modules/next/dist/docs/`. Heed deprecation notices.

## Layout (App Router)

```
app/(site)/            Public pages with the 2-row header + footer: / · /gioi-thieu (same page, for signed-in people) · /dang-nhap · /dang-ky · /thanh-tich · /cai-app · policy pages
app/(app)/             The web app, guests included: /hoc · /huy-hieu · /tu-vung · /phong-thi · /lop-cua-toi · /vao-lop · /de-chon-loc · /gio-hang · /don-hang · /de-da-mua
app/shell.css          Layout of the web app per theme, and the backgrounds ([data-bg])
app/lam-bai/[id]/      Exam-taking screen (own compact header, student's theme on a quiet background)
app/ket-qua/[id]/      Result + explanations for one attempt, same quiet background
app/quan-tri/          Teacher area (create/edit/import exams). Teacher/admin only, noindex, always Tide. Shared classes in ui.tsx
app/sitemap.ts, robots.ts
components/            Shared UI (Header, Footer, ExamCard, SectionTitle, Logo, …)
components/app/        Web app shell: ThemeRoot, Session (me, XP, look, logout), AppShell (menus), AppFooter, AppPage, LookPicker
lib/look.ts            Themes, backgrounds, and the script that paints the saved look before React starts
lib/site.ts            THE single config for center info (hotline, email, address, company, MST, socials) + NAV
lib/images.ts          Image URLs (Unsplash placeholders, swap for real photos here)
lib/api.ts             API clients (`serverApi`, `browserApi`) + re-exported schema types
lib/data.ts            Public data for server components (getExams, getVocabSets), per request
lib/image-loader.ts    next/image loader (Unsplash CDN resizing; no sharp / optimizer)
proxy.ts               Sends signed-in people from / to /hoc. Forwards /api/* to API_INTERNAL_URL at request time (Next 16 "proxy" = old middleware)
scripts/mock-api.mjs   Fake API with sample data, development only (below)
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

## Themes

- `ThemeRoot` renders `<div id="app" data-theme data-bg>`. Only `LOOK_SCRIPT` (before paint) and `SessionProvider` write these attributes; never set them as React props.
- Same classes in every theme, values change. Orbit is dark: `bg-white` is the theme's surface, `text-white` stays white, dark blocks use `bg-solid`, never `bg-brand-ink`. Things that must be white for real (QR codes) use a literal white.
- Call `refresh()` from `useSession()` after something that earns XP. The rules live in Go (`internal/progress`); the client only shows them.
- A new background: picture in `public/bg`, rule in `app/shell.css`, name in `lib/look.ts`, id in `internal/user/user.go` and `docs/openapi.yaml`. No migration.
- The cookie check in `proxy.ts` is only a hint. `/hoc` asks the API and offers to sign in when the session is dead, so nothing loops.

## Landing page (legacy-html is the source of truth)

- Content and layout come from `legacy-html/*.html`, colors and fonts from Atlas.
- Keep the signature details: section titles with the star decoration (`.title-spark`), `.squiggle` underline, exam cards with the colored "ĐỀ THI THỬ" band, the 2-row sticky header whose top row collapses on scroll, and the dark footer with the Bộ Công Thương block.
- Fonts via `next/font/google` with `subsets: ['latin', 'vietnamese']`.
- No hex colors in components: add a token in `packages/tokens/tokens.js`, then `pnpm --filter @msnhung/tokens build`.
- Don't fabricate content: teachers and student achievements keep `[...]` placeholders until real data exists.

## Looking at pages without Docker

```
node apps/web/scripts/mock-api.mjs                                        # port 8090, any password: hocsinh@ · moi@ · co@example.com
API_INTERNAL_URL=http://localhost:8090 pnpm --filter web dev --port 3100
node apps/web/scripts/shots.mjs x student orbit:whale /hoc /tu-vung        # 390 + 1440px into screenshots/, reports overflow
node apps/web/scripts/check-contrast.mjs student tide /hoc                 # text under 4.5:1
node apps/web/scripts/check-flows.mjs                                      # redirects, theme, flashcards, exam resume
```

From Git Bash first run `export MSYS_NO_PATHCONV=1`, or it rewrites `/x` into Windows paths. Check every page at **390px** and **1440px**, student pages in all three themes. The mock is not proof that the Go API works.

## Commands

`pnpm --filter web dev` · `pnpm --filter web lint` · `pnpm --filter web typecheck` (runs `next typegen` first, which generates `PageProps`/`LayoutProps`) · `pnpm --filter web build` · `pnpm --filter web screenshot`
