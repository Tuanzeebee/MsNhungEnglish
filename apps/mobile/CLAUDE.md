# apps/mobile — Expo app

Expo SDK 58 · Expo Router (routes in `src/app/`) · NativeWind 4 (Tailwind **v3**, the web uses v4) · TypeScript 6.
Expo changes a lot between SDKs: read the versioned docs (`https://docs.expo.dev/versions/v58.0.0/`, index at `https://docs.expo.dev/llms.txt`) before using an Expo API you don't know.

## Layout

```
src/app/_layout.tsx          Root Stack: fonts (Nunito), AuthProvider, screen titles
src/app/(tabs)/              Tabs: index (exam list) · vocab (sets) · account (profile + history)
src/app/exam/[id].tsx        Intro → take exam (server deadline, auto-submit) → result
src/app/result/[id].tsx      Score + review with explanations
src/app/vocab/[slug].tsx     Flashcards, expo-speech pronunciation, known words
src/app/login.tsx            Modal: login / register
src/lib/api.ts               API client (shared @msnhung/api-client) + tokens in expo-secure-store
src/lib/auth.tsx             AuthProvider / useAuth
src/components/              Button, Loading, Empty, Tag, AudioButton
tailwind.config.js           Colors from @msnhung/tokens; fonts: font-nunito / -semibold / -bold / -black
```

## API and auth

- Every request sends `X-Client: mobile`, so the API returns tokens in the body (no cookies). Access token goes in `Authorization: Bearer`. On 401 `src/lib/api.ts` refreshes once with the stored refresh token (rotating) and retries.
- Base URL: `EXPO_PUBLIC_API_URL`, else `http://10.0.2.2:8080` on the Android emulator and `http://localhost:8080` on iOS simulator. On a real phone use the computer's LAN IP: `EXPO_PUBLIC_API_URL=http://192.168.1.10:8080 pnpm --filter mobile start` (Expo reads `.env` from `apps/mobile/`, not the repo root).
- The server grades and enforces the deadline. Never compute scores on the device.

## Rules

- Install native libraries with `pnpm exec expo install <pkg>` (from `apps/mobile`), never plain `pnpm add`: it picks SDK-compatible versions. Then run `pnpm --filter mobile doctor`.
- No hex colors in components: use Tailwind classes or `tokens.colors` from `@msnhung/tokens` (needed for props like `color=`).
- React Native needs one font family per weight: use `font-nunito*` classes, not `font-bold`.
- `ios/` and `android/` are generated (CNG); configure through `app.json`. App icons and splash are still the Expo defaults: replace in `assets/images/`.

## Commands

`make mobile` (= `pnpm --filter mobile start`) · `pnpm --filter mobile typecheck` · `pnpm --filter mobile doctor` · bundle check without a device: `pnpm --filter mobile exec expo export --platform android --output-dir <tmp>`
