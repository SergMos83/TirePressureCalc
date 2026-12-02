/**
 * Telegram Stars (XTR) invoice handler — zero-dependency edge template.
 *
 * This file deliberately lives outside `src/`, so the frontend `tsc -b` and
 * `vite build` never see it: it is deployed on its own.
 *
 * Target runtimes: Cloudflare Workers (default export with `fetch`) or any
 * edge runtime offering the standard `Request`/`Response`/`fetch` trio —
 * see `server/README.md` for the Vercel Edge adapter and the deploy steps.
 *
 * Endpoints
 *   POST /create-invoice → `{ invoiceUrl }`  (Bot API `createInvoiceLink`)
 *   POST /webhook        → `{ ok: true }`    (answers `pre_checkout_query`)
 *   GET  /               → health check
 *
 * The webhook is also the bot's update sink: besides the Stars payment updates it
 * serves the stateless feedback / bug-report flow of `./feedback` (`/start`
 * keyboard, `/feedback`, `start_feedback` callback, forwarding to `ADMIN_CHAT_ID`
 * and the one-tap developer reply). Payment updates are handled first and keep
 * the exact behaviour they had before that flow was added.
 *
 * The bot token comes exclusively from the `BOT_TOKEN` environment secret: it
 * is never read from the request and must never be committed to the repo.
 *
 * Note: Telegram invoices for Stars use `currency: "XTR"` and an empty
 * `provider_token` (Telegram is the payment provider itself).
 */

import type { TelegramApiCaller } from './feedback'
import { handleFeedbackUpdate } from './feedback'

const TELEGRAM_API_BASE = 'https://api.telegram.org'

/** Mirrors `STARS_MIN_AMOUNT` / `STARS_MAX_AMOUNT` of `@/services/stars`. */
const MIN_STARS_AMOUNT = 1
const MAX_STARS_AMOUNT = 2500

const INVOICE_TITLE = 'Поддержка калькулятора'
const INVOICE_DESCRIPTION = 'Спасибо, что пользуетесь калькулятором давления для велосипеда!'
const INVOICE_PAYLOAD_PREFIX = 'stars-support'

/** Shape of the secrets/bindings the handler needs. */
export interface StarsWorkerEnv {
  /** Bot token of the Mini App bot (`123456:ABC…`). Required. */
  readonly BOT_TOKEN?: string
  /** Allowed CORS origin; defaults to `*` — set it to the deployment origin. */
  readonly ALLOWED_ORIGIN?: string
  /**
   * Numeric Telegram user id of the developer. Optional: without it the feedback
   * flow stays inactive and the Stars handlers are unaffected.
   */
  readonly ADMIN_CHAT_ID?: string
  /** Public HTTPS URL of the mini app for the `/start` keyboard. Optional. */
  readonly WEB_APP_URL?: string
}

/** Subset of the Bot API answer that the handler inspects. */
interface TelegramApiAnswer {
  readonly ok: boolean
  readonly result?: unknown
  readonly description?: string
}

export default {
  fetch(request: Request, env: StarsWorkerEnv): Promise<Response> {
    return handleStarsRequest(request, env)
  },
}

/**
 * Entry point shared by every runtime: routing looks at the trailing path
 * segment, so the handler also works when deployed under a sub-path.
 */
export async function handleStarsRequest(
  request: Request,
  env: StarsWorkerEnv,
): Promise<Response> {
  const headers = corsHeaders(env)

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  const path = new URL(request.url).pathname.replace(/\/+$/, '')

  if (request.method === 'POST' && path.endsWith('/create-invoice')) {
    return createInvoice(request, env, headers)
  }
  if (request.method === 'POST' && path.endsWith('/webhook')) {
    return handleWebhook(request, env, headers)
  }
  if (request.method === 'GET') {
    return json({ ok: true, service: 'stars-invoice', endpoint: path }, 200, headers)
  }

  return json({ ok: false, error: 'not_found' }, 404, headers)
}

/**
 * `POST /create-invoice` — body `{ amount: number, initData?: string }`.
 *
 * `initData` is accepted for an optional sender check (see the README); the
 * template only caps the amount, so an invoice can never exceed 2500 stars.
 */
async function createInvoice(
  request: Request,
  env: StarsWorkerEnv,
  headers: Record<string, string>,
): Promise<Response> {
  const botToken = readBotToken(env)
  if (botToken === null) {
    return json({ ok: false, error: 'BOT_TOKEN is not configured' }, 500, headers)
  }

  const amount = readAmount(await readJson(request))
  if (amount === null) {
    return json(
      {
        ok: false,
        error: `amount must be an integer between ${MIN_STARS_AMOUNT} and ${MAX_STARS_AMOUNT}`,
      },
      400,
      headers,
    )
  }

  const answer = await callTelegramApi(botToken, 'createInvoiceLink', {
    title: INVOICE_TITLE,
    description: INVOICE_DESCRIPTION,
    // Unique per invoice, ≤ 128 bytes.
    payload: `${INVOICE_PAYLOAD_PREFIX}:${amount}:${Date.now()}`,
    currency: 'XTR',
    provider_token: '',
    prices: [{ label: INVOICE_TITLE, amount }],
  })

  if (answer === null) {
    return json({ ok: false, error: 'telegram_api_unreachable' }, 502, headers)
  }
  if (!answer.ok || typeof answer.result !== 'string') {
    // `description` never contains the bot token, so it is safe to forward.
    return json(
      { ok: false, error: answer.description ?? 'createInvoiceLink failed' },
      502,
      headers,
    )
  }

  return json({ invoiceUrl: answer.result }, 200, headers)
}

/**
 * `POST /webhook` — Telegram update sink.
 *
 * A `pre_checkout_query` must be answered within 10 seconds, so it is confirmed
 * immediately with `ok: true`. `message.successful_payment` needs no answer:
 * Telegram only requires a 2xx (this is where a shop would record the payment).
 *
 * Every other update (commands, plain messages, the feedback button) is handed to
 * `handleFeedbackUpdate`, which never rejects and reports what it did in
 * `{ handled }`. The stars behaviour above is untouched by that delegation.
 */
async function handleWebhook(
  request: Request,
  env: StarsWorkerEnv,
  headers: Record<string, string>,
): Promise<Response> {
  const botToken = readBotToken(env)
  if (botToken === null) {
    return json({ ok: false, error: 'BOT_TOKEN is not configured' }, 500, headers)
  }

  const update = await readJson(request)
  const queryId = readPreCheckoutQueryId(update)
  if (queryId !== null) {
    return answerPreCheckoutQuery(botToken, queryId, headers)
  }

  const handled = await handleFeedbackUpdate(update, env, botApiCaller(botToken))
  // successful_payment, /start, anything else — acknowledge and move on.
  return json({ ok: true, handled }, 200, headers)
}

/** Confirms a `pre_checkout_query` so the Stars payment sheet opens. */
async function answerPreCheckoutQuery(
  botToken: string,
  queryId: string,
  headers: Record<string, string>,
): Promise<Response> {
  const answer = await callTelegramApi(botToken, 'answerPreCheckoutQuery', {
    pre_checkout_query_id: queryId,
    ok: true,
  })
  if (answer === null || !answer.ok) {
    return json({ ok: false, error: 'answerPreCheckoutQuery failed' }, 502, headers)
  }

  return json({ ok: true, handled: 'pre_checkout_query' }, 200, headers)
}

/**
 * Boolean view of `callTelegramApi` for `./feedback`: the flow only needs to know
 * whether Telegram accepted the call, never why it did not.
 */
function botApiCaller(botToken: string): TelegramApiCaller {
  return async (method, payload) => {
    const answer = await callTelegramApi(botToken, method, payload)
    return answer !== null && answer.ok
  }
}

function corsHeaders(env: StarsWorkerEnv): Record<string, string> {
  const configuredOrigin = typeof env.ALLOWED_ORIGIN === 'string' ? env.ALLOWED_ORIGIN.trim() : ''
  return {
    // `*` is fine for a public invoice endpoint; pin it to the Pages origin to
    // keep other sites from creating invoices on the bot's behalf.
    'Access-Control-Allow-Origin': configuredOrigin === '' ? '*' : configuredOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json; charset=utf-8',
  }
}

function json(payload: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), { status, headers })
}

function readBotToken(env: StarsWorkerEnv): string | null {
  const token = typeof env.BOT_TOKEN === 'string' ? env.BOT_TOKEN.trim() : ''
  return token === '' ? null : token
}

/** Parsed JSON body, or `null` when the request is not valid JSON. */
async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

/** Validates the requested amount before it can reach the Bot API. */
function readAmount(body: unknown): number | null {
  if (!isRecord(body)) {
    return null
  }
  const amount = body.amount
  if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    return null
  }
  if (amount < MIN_STARS_AMOUNT || amount > MAX_STARS_AMOUNT) {
    return null
  }
  return amount
}

function readPreCheckoutQueryId(update: unknown): string | null {
  if (!isRecord(update)) {
    return null
  }
  const query = update.pre_checkout_query
  if (!isRecord(query)) {
    return null
  }
  return typeof query.id === 'string' && query.id !== '' ? query.id : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Calls a Bot API method; `null` means "Telegram unreachable or not JSON". */
async function callTelegramApi(
  botToken: string,
  method: string,
  payload: Record<string, unknown>,
): Promise<TelegramApiAnswer | null> {
  try {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data: unknown = await response.json()
    if (!isRecord(data)) {
      return null
    }
    return {
      ok: data.ok === true,
      result: data.result,
      description: typeof data.description === 'string' ? data.description : undefined,
    }
  } catch {
    return null
  }
}
