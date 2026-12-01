/**
 * Vercel route — `https://<project>.vercel.app/api/webhook`
 *
 * Telegram update sink for the Stars donation flow. Register it once with
 *
 *   https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<project>.vercel.app/api/webhook
 *
 * `pre_checkout_query` updates are delegated to `server/stars-worker.ts`, which
 * answers `answerPreCheckoutQuery { ok: true }` immediately (Telegram requires
 * an answer within 10 seconds). Other updates (`successful_payment`, `/start`)
 * are acknowledged with a plain `{ ok: true }`, so Telegram never retries them.
 *
 * Runtime / secrets: see `api/create-invoice.ts` — Edge runtime, `BOT_TOKEN`
 * from the Vercel project environment variables.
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
  }
}
