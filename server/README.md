# Telegram Stars invoice handler (deploy template)

Minimal, **zero-dependency** backend for the «Поддержать развитие калькулятора»
block. It lives outside `src/` on purpose: the frontend `tsc -b` / `vite build`
ignore it, so the static GitHub Pages bundle stays untouched.

The bot token never reaches the browser — the mini app only receives a ready
invoice link and hands it to `Telegram.WebApp.openInvoice`.

## Endpoints

| Method | Path              | Purpose                                                            |
| ------ | ----------------- | ------------------------------------------------------------------ |
| POST   | `/create-invoice` | `{ amount }` → `{ invoiceUrl }` via Bot API `createInvoiceLink`     |
| POST   | `/webhook`        | Answers `pre_checkout_query` with `ok: true` within the 10 s limit  |
| GET    | `/`               | Health check (`{ ok: true, service: "stars-invoice" }`)             |
| OPTIONS| any               | CORS preflight                                                     |

Stars invoices always use `currency: "XTR"` and `provider_token: ""`
(Telegram is the payment provider), so no payment-provider account is needed.

## Environment

| Name             | Required | Description                                                        |
| ---------------- | -------- | ------------------------------------------------------------------ |
| `BOT_TOKEN`      | yes      | Bot token from [@BotFather](https://t.me/BotFather). Secret only.  |
| `ALLOWED_ORIGIN` | no       | CORS origin, e.g. `https://<project>.vercel.app`. Defaults to `*`. |
| `ADMIN_CHAT_ID`  | no       | Numeric Telegram user id that receives feedback / bug reports.     |
| `WEB_APP_URL`    | no       | Mini App URL used by the `/start` keyboard (default below).        |

Never commit the token: it goes into the runtime secret store (below) and only
there. The handler reads it with `env.BOT_TOKEN` and refuses to start a request
without it.

## Feedback / bug-report flow (`server/feedback.ts`)

The same webhook doubles as the bot's update sink. It is stateless — nothing is
stored — and it is a no-op unless `ADMIN_CHAT_ID` is a numeric id.

| Trigger                                   | Result                                                        |
| ----------------------------------------- | ------------------------------------------------------------- |
| `/start`                                  | Welcome message + inline keyboard (calculator · 🛠 feedback)   |
| `/start feedback`, `/feedback`            | `force_reply` prompt «Опишите баг или идею...»                |
| Inline button `start_feedback`            | Callback answered, then the same prompt                       |
| Any other user message (text / screenshot) | Header `[UID:<id>]` + `copyMessage` to `ADMIN_CHAT_ID`, thank-you to the user |
| Developer replies to that header           | Reply delivered to the user as «💬 Ответ разработчика:»        |

`successful_payment` and `pre_checkout_query` are handled before the feedback
flow and keep their previous behaviour untouched; unknown commands are ignored.

## Deploy on Cloudflare Workers (free plan)

1. Create the bot in [@BotFather](https://t.me/BotFather) (`/newbot`) and copy
   the token. The same bot must host the mini app (`/newapp` or `/setmenubutton`).
2. In `server/`, add a `wrangler.toml` (not committed if you prefer the CLI-only
   flow):

   ```toml
   name = "tire-stars"
   main = "stars-worker.ts"
   compatibility_date = "2025-01-01"
   ```

3. Store the token as a secret (it is asked interactively, never stored in the
   repo or in `wrangler.toml`):

   ```powershell
   npx wrangler secret put BOT_TOKEN
   ```

4. Optional, restrict CORS to the deployed frontend:

   ```powershell
   npx wrangler secret put ALLOWED_ORIGIN   # e.g. https://<user>.github.io
   ```

5. Deploy:

   ```powershell
   npx wrangler deploy
   ```

   The CLI prints the public URL, e.g.
   `https://tire-stars.<account>.workers.dev`. `GET /` must answer
   `{"ok":true,"service":"stars-invoice"}`.

6. Register the webhook, otherwise `pre_checkout_query` is never confirmed and
   payments fail:

   ```powershell
   curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://tire-stars.<account>.workers.dev/webhook"
   ```

## Connect the frontend

The mini app reads `VITE_STARS_API_URL` at build time (see
`src/types/env.d.ts` and `src/services/stars.ts`):

- locally: create `.env.local` (gitignored) with
  `VITE_STARS_API_URL=https://tire-stars.<account>.workers.dev`;
- GitHub Pages: add the same value as a repository **Actions variable**
  (`Settings → Secrets and variables → Actions → Variables`) and expose it to
  the build step in `.github/workflows/deploy.yml`, e.g.
  `env: VITE_STARS_API_URL: ${{ vars.VITE_STARS_API_URL }}`.

Without the variable the support block still renders and calmly explains
«Оплата звёздами скоро заработает — спасибо за интерес!» — no broken request is
ever sent.

## Vercel (Edge Functions, already wired)

The repository ships two thin adapters at the project root, so
`https://<project>.vercel.app/api/create-invoice` and `/api/webhook` work out of
the box once the project is deployed:

| File                   | Route                | Exports                                  |
| ---------------------- | -------------------- | ---------------------------------------- |
| `api/create-invoice.ts` | `/api/create-invoice` | `POST`, `OPTIONS` (+ edge default export) |
| `api/webhook.ts`        | `/api/webhook`        | `POST` (+ edge default export)            |

Both files only inject `process.env.BOT_TOKEN` / `process.env.ALLOWED_ORIGIN`
into `handleStarsRequest()` from `stars-worker.ts`, so all logic stays in one
place. They declare `export const config = { runtime: 'edge' }` and are
type-checked by the separate `tsconfig.api.json` project (`tsc -b`), which keeps
them out of the browser bundle.

Steps:

1. **Settings → Environment Variables** → add `BOT_TOKEN` (Production and
   Preview). Never put it in a committed file.
2. Optional: add `ALLOWED_ORIGIN` (e.g. `https://tire-pressure-calc.vercel.app`) to
   pin CORS to the real frontend, `ADMIN_CHAT_ID` (your numeric user id) to
   enable the feedback flow, and `WEB_APP_URL` if the `/start` keyboard should
   point at a non-default deployment.
3. Redeploy, then check the endpoint (a `500` with
   `"BOT_TOKEN is not configured"` means step 1 was missed):

   ```powershell
   curl -X POST https://tire-pressure-calc.vercel.app/api/create-invoice -H "Content-Type: application/json" -d '{\"amount\":26}'
   ```

   Expected: `{"invoiceUrl":"https://t.me/$..."}`.

4. Register the webhook once, after the first deploy (otherwise
   `pre_checkout_query` is never confirmed and payments fail):

   ```powershell
   curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://tire-pressure-calc.vercel.app/api/webhook"
   ```

5. Point the frontend at the same deployment and rebuild — the app appends
   `/create-invoice` itself, so the value is the bare origin:
   `VITE_STARS_API_URL=https://tire-pressure-calc.vercel.app`. On GitHub Pages
   set it as the Actions variable described above.

The `api/` folder is never imported by `src/`, so the static Vite/GitHub Pages
bundle is unchanged, and the same two routes also deploy unchanged to
Cloudflare Workers via the `fetch` export of `stars-worker.ts`.


## Local test

```powershell
cd server
npx wrangler dev --local        # http://localhost:8787
```

`BOT_TOKEN` can be provided for local runs via a `.dev.vars` file in `server/`
(gitignored — never commit it), then set
`VITE_STARS_API_URL=http://localhost:8787` in `.env.local`.

## Hardening notes

- Amounts are validated server-side (`1…2500`), so a crafted request cannot
  create a bigger invoice.
- `initData` is forwarded by the app and can be verified against
  `BOT_TOKEN` (HMAC-SHA256, see the [Telegram docs](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app))
  to reject invoices created outside the mini app — recommended before a public
  launch.
- The webhook is unauthenticated by design of the template; set
  `setWebhook`'s `secret_token` and check the `X-Telegram-Bot-Api-Secret-Token`
  header if you record payments.
- Cloudflare's free tier covers 100 000 requests/day, far beyond a support
  button's traffic.
