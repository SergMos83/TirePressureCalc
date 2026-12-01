/**
 * Vercel route — `https://<project>.vercel.app/api/create-invoice`
 *
 * Web-standard adapter for the Telegram Stars invoice handler. The whole
 * logic lives in `server/stars-worker.ts` (also deployed to Cloudflare
 * Workers), so this file is only glue: it injects the runtime secrets into the
 * runtime-agnostic handler and keeps the route thin.
 *
 * Runtime
 *   `export const config = { runtime: 'edge' }` — Edge Functions are the
 *   documented Web-standard target (`Request` → `Response`), which is exactly
 *   the signature `handleStarsRequest` expects. Plain Serverless (Node)
 *   functions also understand the named `POST` / `OPTIONS` exports below, so
 *   the route keeps working if the runtime setting is ever dropped.
 *
 * Secrets
 *   `BOT_TOKEN` (required) and `ALLOWED_ORIGIN` (optional) come from the Vercel
 *   project environment variables — never from the request and never from the
 *   repository.
 */

import type { StarsWorkerEnv } from '../server/stars-worker'
import { handleStarsRequest } from '../server/stars-worker'

/** Deploy as an Edge Function: only `Request`, `Response` and `fetch` are used. */
export const config = { runtime: 'edge' }

/** `POST /api/create-invoice` — body `{ amount: number, initData?: string }`. */
export function POST(request: Request): Promise<Response> {
  return handleStarsRequest(request, readEnv())
}

/** CORS preflight for the browser-side `requestStarsInvoice` call. */
export function OPTIONS(request: Request): Promise<Response> {
  return handleStarsRequest(request, readEnv())
}

/**
 * Default export keeps Vercel's documented Edge signature
 * (`export default function handler(request: Request)`) working; routing is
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
