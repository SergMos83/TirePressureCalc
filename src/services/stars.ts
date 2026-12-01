import type {
  StarsDonationOutcome,
  StarsErrorCode,
  StarsFetch,
  StarsPaymentStatus,
  StarsRequestInit,
  StarsResponse,
  TelegramInvoiceWebApp,
  TelegramWebAppGlobal,
} from '@/types/stars'

/**
 * Telegram Stars (XTR) donation service.
 *
 * The browser never calls the Bot API itself: it asks the serverless invoice
 * handler (`server/stars-worker.ts`) for an invoice link and then hands that
 * link to `Telegram.WebApp.openInvoice`. The bot token therefore never reaches
 * the client.
 *
 * Every failure becomes a typed `StarsError` (or a calm outcome value), so the
 * UI can show an inline Russian message instead of an unhandled rejection.
 * Outside Telegram, or when `VITE_STARS_API_URL` is not configured, the flow
 * stops before any network request is made.
 *
 * "Inside Telegram" is decided by the presence of `window.Telegram.WebApp` plus
 * the invoice APIs it exposes — never by `openInvoice` alone: older clients and
 * partially initialized webviews expose `initData` without it, and reporting
 * `outside_telegram` for them was the false positive this module now avoids.
 */

/** Telegram's minimum amount for a Stars invoice. */
export const STARS_MIN_AMOUNT = 1

/** Telegram's maximum amount for a Stars invoice. */
export const STARS_MAX_AMOUNT = 2500

/** Invoice request timeout: the payment sheet must feel instant. */
export const STARS_REQUEST_TIMEOUT_MS = 8000

/** Typed, user-explainable failure of the Stars flow. */
export class StarsError extends Error {
  readonly code: StarsErrorCode

  constructor(code: StarsErrorCode, message: string) {
    super(message)
    this.name = 'StarsError'
    this.code = code
  }
}

/**
 * Optional seams for tests and non-browser runtimes. The UI calls the service
 * without them, i.e. with the configured URL and the global `fetch`.
 */
export interface StarsRequestOptions {
  /** Base URL override; defaults to `import.meta.env.VITE_STARS_API_URL`. */
  readonly apiUrl?: string
  /** `fetch` override — the Node test runner has no browser request stack. */
  readonly fetchImpl?: StarsFetch
  /** Timeout override in ms; defaults to `STARS_REQUEST_TIMEOUT_MS`. */
  readonly timeoutMs?: number
}

/** `true` when a Stars invoice backend is configured for this build. */
export function isStarsConfigured(): boolean {
  return readStarsApiUrl() !== ''
}

/**
 * Requests a Stars invoice link for `amountStars`.
 *
 * @param amountStars Integer amount, `1…2500` (validated before any request).
 * @param initData Telegram `initData` of the current user, forwarded to the
 *   handler so it can verify the sender (optional).
 * @throws {StarsError} `STARS_NOT_CONFIGURED` | `STARS_INVALID_AMOUNT` |
 *   `STARS_NETWORK_ERROR` | `STARS_TIMEOUT` | `STARS_SERVER_ERROR` |
 *   `STARS_INVALID_RESPONSE`.
 */
export async function requestStarsInvoice(
  amountStars: number,
  initData?: string,
  options: StarsRequestOptions = {},
): Promise<string> {
  assertValidAmount(amountStars)

  const apiUrl = normalizeApiBaseUrl(options.apiUrl ?? readStarsApiUrl())
  if (apiUrl === '') {
    throw new StarsError(
      'STARS_NOT_CONFIGURED',
      'Сервис оплаты звёздами ещё не подключён: не задан VITE_STARS_API_URL.',
    )
  }

  const fetchImpl = options.fetchImpl ?? readGlobalFetch()
  if (fetchImpl === undefined) {
    throw new StarsError('STARS_NETWORK_ERROR', 'В этом окружении нет доступа к сети.')
  }

  const timeoutMs = normalizeTimeout(options.timeoutMs)
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  const request: StarsRequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountStars, initData: initData ?? null }),
    signal: controller.signal,
  }

  let response: StarsResponse
  try {
    response = await fetchImpl(`${apiUrl}/create-invoice`, request)
  } catch {
    if (controller.signal.aborted) {
      throw new StarsError('STARS_TIMEOUT', `Сервис оплаты не ответил за ${timeoutMs} мс.`)
    }
    throw new StarsError('STARS_NETWORK_ERROR', 'Не удалось связаться с сервисом оплаты.')
  } finally {
    clearTimeout(timeoutId)
  }

  if (!response.ok) {
    throw new StarsError(
      'STARS_SERVER_ERROR',
      `Сервис оплаты вернул ошибку ${response.status}.`,
    )
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new StarsError('STARS_INVALID_RESPONSE', 'Сервис оплаты вернул некорректный ответ.')
  }

  const invoiceUrl = readInvoiceUrl(payload)
  if (invoiceUrl === null) {
    throw new StarsError('STARS_INVALID_RESPONSE', 'В ответе сервиса оплаты нет ссылки на счёт.')
  }

  return invoiceUrl
}

/**
 * Full donation flow: guards the environment, requests the invoice and opens
 * the native Telegram payment sheet (or hands the link to the client).
 *
 * Never rejects — every branch maps onto `StarsDonationOutcome`, so the UI can
 * render exactly one status line per tap.
 */
export async function openStarsDonation(
  amountStars: number,
  options: StarsRequestOptions = {},
): Promise<StarsDonationOutcome> {
  const webApp = readTelegramWebApp()
  if (webApp === null) {
    // Plain desktop browser: `window.Telegram` is never injected there.
    return 'outside_telegram'
  }

  const initData = readInitData(webApp)
  const canOpenInvoice = typeof webApp.openInvoice === 'function'
  const canOpenTelegramLink = typeof webApp.openTelegramLink === 'function'
  if (!canOpenInvoice && !canOpenTelegramLink) {
    // No payment API at all. `initData` still proves we are inside Telegram
    // (e.g. a webview where the Telegram script loaded partially), so claiming
    // "outside Telegram" here would be the very false positive we avoid.
    return initData === undefined ? 'outside_telegram' : 'unsupported_client'
  }

  let invoiceUrl: string
  try {
    invoiceUrl = await requestStarsInvoice(amountStars, initData, options)
  } catch (error) {
    return toDonationOutcome(error)
  }

  if (canOpenInvoice) {
    return openInvoiceSheet(webApp, invoiceUrl)
  }
  return openInvoiceLink(webApp, invoiceUrl)
}

/**
 * Reads `VITE_STARS_API_URL` at call time.
 *
 * Vite replaces `import.meta.env.*` at build time. The Node test runner has no
 * `import.meta.env` at all, hence the guard: an unconfigured build and a
 * runtime without Vite env both simply report "not configured".
 */
function readStarsApiUrl(): string {
  try {
    const value: unknown = import.meta.env.VITE_STARS_API_URL
    return typeof value === 'string' ? value.trim() : ''
  } catch {
    return ''
  }
}

/** Strips trailing slashes so `${apiUrl}/create-invoice` never doubles them. */
function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '')
}

/** `fetch` of the current runtime, bound to `globalThis` (unbound fetch throws). */
function readGlobalFetch(): StarsFetch | undefined {
  const scope = globalThis as unknown as Record<string, unknown>
  const candidate = scope.fetch
  return typeof candidate === 'function' ? (candidate as StarsFetch).bind(globalThis) : undefined
}

function normalizeTimeout(timeoutMs: number | undefined): number {
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return STARS_REQUEST_TIMEOUT_MS
  }
  return timeoutMs
}

function assertValidAmount(amountStars: number): void {
  if (
    !Number.isInteger(amountStars) ||
    amountStars < STARS_MIN_AMOUNT ||
    amountStars > STARS_MAX_AMOUNT
  ) {
    throw new StarsError(
      'STARS_INVALID_AMOUNT',
      `Количество звёзд должно быть целым числом от ${STARS_MIN_AMOUNT} до ${STARS_MAX_AMOUNT}.`,
    )
  }
}

/** The handler answers `{ invoiceUrl: string }`; anything else is a contract break. */
function readInvoiceUrl(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) {
    return null
  }
  const invoiceUrl = (payload as { invoiceUrl?: unknown }).invoiceUrl
  if (typeof invoiceUrl !== 'string') {
    return null
  }
  const trimmed = invoiceUrl.trim()
  return trimmed.startsWith('https://') ? trimmed : null
}

/**
 * Reads `window.Telegram.WebApp` structurally — `window` itself is not part of
 * the Node type environment the tests use, while `globalThis` is the same
 * object inside a browser.
 *
 * The object is returned as soon as it exists: `openInvoice` is deliberately
 * *not* required here, because older clients and partially initialized
 * webviews expose `initData` without it (see `openStarsDonation`).
 */
function readTelegramWebApp(): TelegramInvoiceWebApp | null {
  const scope = globalThis as unknown as { Telegram?: TelegramWebAppGlobal }
  const webApp: unknown = scope.Telegram?.WebApp
  if (typeof webApp !== 'object' || webApp === null) {
    return null
  }
  return webApp as TelegramInvoiceWebApp
}

function readInitData(webApp: TelegramInvoiceWebApp): string | undefined {
  const initData = webApp.initData
  return typeof initData === 'string' && initData.trim() !== '' ? initData : undefined
}

/**
 * Opens the invoice sheet and resolves with the terminal status.
 *
 * Bot API 8.x clients return a promise from `openInvoice`, older ones only call
 * the callback; both paths are handled and the first answer wins.
 */
function openInvoiceSheet(
  webApp: TelegramInvoiceWebApp,
  invoiceUrl: string,
): Promise<StarsDonationOutcome> {
  if (typeof webApp.openInvoice !== 'function') {
    // Caller checked the capability; keep the promise contract even if a client
    // removes the method between the check and the call.
    return Promise.resolve<StarsDonationOutcome>('failed')
  }

  return new Promise<StarsDonationOutcome>((resolve) => {
    let settled = false
    const finish = (outcome: StarsDonationOutcome): void => {
      if (settled) {
        return
      }
      settled = true
      resolve(outcome)
    }

    try {
      const result: unknown = webApp.openInvoice?.(invoiceUrl, (status) =>
        finish(normalizeInvoiceStatus(status)),
      )
      if (isPromiseLike(result)) {
        void result.then(
          (status) => finish(normalizeInvoiceStatus(status)),
          () => finish('failed'),
        )
      }
    } catch {
      finish('failed')
    }
  })
}

/**
 * Fallback for clients that expose no `openInvoice` (older Telegram builds,
 * partially initialized webviews).
 *
 * The already fetched `https://t.me/$…` invoice link is handed to the Telegram
 * client itself, which opens the payment screen in its own context. The mini app
 * cannot observe the result of that payment, so the calm `pending` outcome is
 * reported — it is never `outside_telegram`, because `initData` proved we are
 * inside Telegram.
 */
function openInvoiceLink(
  webApp: TelegramInvoiceWebApp,
  invoiceUrl: string,
): StarsDonationOutcome {
  if (typeof webApp.openTelegramLink !== 'function') {
    return 'failed'
  }

  try {
    const result: unknown = webApp.openTelegramLink(invoiceUrl)
    if (isPromiseLike(result)) {
      // Newer clients return a promise; the UI does not wait for the payment.
      void Promise.resolve(result).catch(() => undefined)
    }
    return 'pending'
  } catch {
    return 'failed'
  }
}

function normalizeInvoiceStatus(rawStatus: unknown): StarsPaymentStatus {
  switch (rawStatus) {
    case 'paid':
    case 'cancelled':
    case 'failed':
    case 'pending':
      return rawStatus
    default:
      return 'failed'
  }
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const then = (value as { then?: unknown }).then
  return typeof then === 'function'
}

function toDonationOutcome(error: unknown): StarsDonationOutcome {
  if (error instanceof StarsError && error.code === 'STARS_NOT_CONFIGURED') {
    return 'not_configured'
  }
  // Invalid amounts are validated by the UI too; anything else is "try later".
  return 'error'
}
