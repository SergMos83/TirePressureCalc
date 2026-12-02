/**
 * Vercel route — `https://<project>.vercel.app/api/webhook`
 *
 * Telegram update sink for the Stars donation flow and the feedback flow.
 * Register it once with
 *
 *   https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<project>.vercel.app/api/webhook
 *
 * `pre_checkout_query` updates are answered with `answerPreCheckoutQuery
 * { ok: true }` immediately (Telegram requires an answer within 10 seconds);
 * `successful_payment`, `/start`, `/feedback`, the `start_feedback` button and
 * plain user messages are handled by `server/feedback.ts`. Every update is
 * acknowledged with a 2xx, so Telegram never retries them.
 *
 * Runtime / secrets: see `api/create-invoice.ts` — Edge runtime, `BOT_TOKEN`,
 * `ALLOWED_ORIGIN`, `ADMIN_CHAT_ID` and `WEB_APP_URL` from the Vercel project
 * environment variables.
 */

import type { StarsWorkerEnv } from '../server/stars-worker'
import { handleStarsRequest } from '../server/stars-worker'

/** Deploy as an Edge Function: only `Request`, `Response` and `fetch` are used. */
export const config = { runtime: 'edge' }

/** `POST /api/webhook` — a Telegram `Update` object. */
export function POST(request: Request): Promise<Response> {
  return handleStarsRequest(request, readEnv())
}

/**
 * Default export keeps Vercel's documented Edge signature working; routing is
 * still done by `handleStarsRequest` on the request path and method.
 */
export default function handler(request: Request): Promise<Response> {
  return handleStarsRequest(request, readEnv())
}

function readEnv(): StarsWorkerEnv {
  return {
    BOT_TOKEN: process.env.BOT_TOKEN,
    ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN,
    // Optional: a numeric developer id enables the feedback flow. Unset, empty
    // or non-numeric values are ignored by `server/feedback.ts`, so the Stars
    // handlers keep working with this variable missing entirely.
    ADMIN_CHAT_ID: process.env.ADMIN_CHAT_ID,
    WEB_APP_URL: process.env.WEB_APP_URL,
  }
}
