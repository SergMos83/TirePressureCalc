# Task 8: Telegram Stars Donation UI & Serverless Invoice Handler

## Goal
Add a clean, non-intrusive **Telegram Stars (`XTR`)** support block below the calculation results with cycling-themed preset star tiers (**1 ⭐️**, **26 ⭐️**, **29 ⭐️**) and graceful fallback/error handling when the backend invoice service is not yet configured or unreachable. Include a lightweight serverless handler template ready for free deployment (Cloudflare Workers / Vercel).

## Requirements

### 1. Stars Payment Service (`src/services/stars.ts`)
- Read `import.meta.env.VITE_STARS_API_URL` (optional string).
- Export `requestStarsInvoice(amountStars: number, initData?: string): Promise<string>`:
  - Validate `amountStars` is an integer between `1` and `2500`.
  - If `VITE_STARS_API_URL` is empty/missing, throw a typed user-friendly error (`STARS_NOT_CONFIGURED`).
  - Perform a `POST` request to `${VITE_STARS_API_URL}/create-invoice` with a timeout (`8000 ms` via `AbortController`) sending `{ amount: amountStars, initData }`.
  - Expect `{ invoiceUrl: string }` in JSON response; throw a typed error on network failure or non-2xx status.
- Export `openStarsDonation(amountStars: number)`:
  - Check if running inside Telegram WebApp (`window.Telegram?.WebApp?.openInvoice`). If opened in a plain browser outside Telegram, return a clear status (`'outside_telegram'`).
  - Call `requestStarsInvoice`, then open `WebApp.openInvoice(invoiceUrl, callback)` and resolve with `'paid' | 'cancelled' | 'failed' | 'pending'`.

### 2. UI Component (`src/components/StarsSupportCard.tsx` & `src/components/ResultDisplay.tsx`)
- Render a compact, tasteful support block at the bottom of `ResultDisplay.tsx` (below the `"расчитано в боте"` signature):
  - Title/subtitle: **«Поддержать развитие калькулятора»**
  - Three cycling-themed preset buttons: **1 ⭐️**, **26 ⭐️**, **29 ⭐️**, plus a toggleable custom-amount input (`1–2500`) with placeholder `"20, 32 или 700"`.
  - Loading state on the clicked button (`disabled` while requesting invoice so double-clicks don't fire duplicate requests).
  - Graceful inline status banner (never `alert()` or unhandled promise rejections):
    - When `VITE_STARS_API_URL` is missing: show a calm neutral note (*«Оплата звёздами скоро заработает — спасибо за интерес!»*).
    - When network/server fails: show a soft retryable note (*«Сервис оплаты временно недоступен. Попробуйте позже»*).
    - When opened outside Telegram: show (*«Откройте мини-приложение в Telegram, чтобы отправить звёзды»*).
    - When `'paid'`: show a celebratory thank-you banner (*«Спасибо за поддержку проекта! ⭐️»*).

### 3. Serverless Invoice & Webhook Template (`server/stars-worker.ts` + `server/README.md`)
- Create a standalone, zero-dependency TypeScript handler compatible with **Cloudflare Workers** / **Vercel Edge** (kept outside `src/` so frontend `tsc -b` and `vite build` stay untouched):
  - `POST /create-invoice`: reads `BOT_TOKEN` from environment secrets, calls `https://telegram.org{BOT_TOKEN}/createInvoiceLink` with `currency: "XTR"`, `provider_token: ""`, `prices: [{ label: "Поддержка калькулятора", amount }]`, returns `{ invoiceUrl }` with proper CORS headers.
  - `POST /webhook`: handles Telegram `pre_checkout_query` updates by immediately calling `answerPreCheckoutQuery` with `ok: true` (must respond within 10s).
  - Add `server/README.md` with short step-by-step deploy instructions (setting `BOT_TOKEN` secret via dashboard/CLI, never committing tokens).

### 4. Tests & Validation (`src/core/__tests__/stars.test.ts`, `AGENT_LOG.md`)
- Add unit tests for `src/services/stars.ts` verifying:
  - Missing `VITE_STARS_API_URL` cleanly throws `STARS_NOT_CONFIGURED`.
  - Invalid amounts (`0`, `-5`, `3000`, `NaN`) are rejected before any network call.
  - Valid mock response returns `invoiceUrl`, and HTTP 500 / timeout throws a clean handled error.
- Run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build` (must pass with 0 errors/warnings) and log Step 8 in `AGENT_LOG.md`.

## Task 9: Vercel Edge Route Adapters (`api/create-invoice.ts` + `api/webhook.ts`)

### Goal
Make `https://tire-pressure-calc.vercel.app/api/create-invoice` and
`https://tire-pressure-calc.vercel.app/api/webhook` work out of the box on
Vercel by reusing `server/stars-worker.ts` instead of duplicating any logic.

### Requirements
- `api/create-invoice.ts` — Web-standard `POST` / `OPTIONS` handler delegating
  to `handleStarsRequest()` with `process.env.BOT_TOKEN`.
- `api/webhook.ts` — Web-standard `POST` handler delegating Telegram
  `pre_checkout_query` updates to `handleStarsRequest()` with
  `process.env.BOT_TOKEN`.
- Keep the frontend bundle untouched: the new files stay outside `src/` and are
  type-checked by a dedicated `tsconfig.api.json` project referenced from the
  root `tsconfig.json` (`tsc -b`), so `vite build` ships exactly the same
  modules as before.
- `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build` must stay 100 %
  green, then commit and push.

### Implementation notes
- `export const config = { runtime: 'edge' }` is Vercel's documented Edge
  switch; a default export mirroring the documented edge signature is kept next
  to the named method handlers, so the route works with either resolution
  strategy.
- `ALLOWED_ORIGIN` is forwarded as well, so CORS can be pinned from the Vercel
  dashboard without a code change.
- `BOT_TOKEN` is read per request; when it is missing the handler answers
  `500 { "ok": false, "error": "BOT_TOKEN is not configured" }`.
- `server/README.md` documents the two routes and the env-var deployment steps.

