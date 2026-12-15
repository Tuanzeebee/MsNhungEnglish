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
lib/api.ts             API clients: `serverApi()` (server components, forwards cookies to API_INTERNAL_URL) and `browserApi` (calls /api/* → rewritten to the Go API)
```

## Calling the API
- Always use `@msnhung/api-client` types. Never hand-write response types. After an API change run `make api-client`.
- Server components call `serverApi()`. It calls `API_INTERNAL_URL` directly and forwards the incoming `cookie` header.
- Client components use `browserApi`. It calls same-origin `/api/v1/...`, which `next.config.ts` rewrites to the API, so httpOnly auth cookies stay first-party.
- On 401 in the browser, call `POST /api/v1/auth/refresh` once, then retry (see `lib/api.ts`).
- Public pages (home, test room, vocab) render on the server for SEO and export `metadata`.

## Matching legacy-html (source of truth for UI)
- Port markup section by section from `legacy-html/*.html` and keep the same Tailwind classes. Tokens keep legacy names (`bg-brand`, `text-brand-ink`, `bg-brand-soft`, `bg-tint-mint`, `text-body`, `max-w-site`) via `@theme` in `app/globals.css`, generated from `packages/tokens`.
- Keep the signature details: section titles with the star decoration (`.title-spark`), `.squiggle` underline, exam cards with the colored "ĐỀ THI THỬ" band, the 2-row sticky header whose top row collapses on scroll, and the dark-ink footer with the Bộ Công Thương block.
- Font: Nunito via `next/font/google` with `subsets: ['latin', 'vietnamese']`.
- Check every page at **390px** (mobile) and **1440px** (desktop): `pnpm --filter web screenshot`.
- Don't fabricate content: teachers and student achievements keep `[...]` placeholders until real data exists.

## Commands
`pnpm --filter web dev` · `pnpm --filter web lint` · `pnpm --filter web typecheck` · `pnpm --filter web build` · `pnpm --filter web screenshot`
