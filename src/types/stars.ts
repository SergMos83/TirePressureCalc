/**
 * Telegram Stars (XTR) donation types.
 *
 * Kept free of React/DOM/SDK dependencies: `@/services/stars` owns the runtime
 * behaviour, this module only describes it, so the UI can map every outcome to
 * a single inline message.
 */

/** Status Telegram reports through the `openInvoice` callback. */
export type StarsPaymentStatus = 'paid' | 'cancelled' | 'failed' | 'pending'

/**
 * Everything a donation attempt can end with — the payment statuses plus the
 * fallback branches the UI has to explain (no backend yet, desktop browser,
 * a Telegram client that exposes no invoice API at all).
 */
export type StarsDonationOutcome =
  | StarsPaymentStatus
  | 'outside_telegram'
  | 'unsupported_client'
  | 'not_configured'
  | 'error'

/** Machine-readable failure codes thrown as `StarsError` by `@/services/stars`. */
export type StarsErrorCode =
  | 'STARS_NOT_CONFIGURED'
  | 'STARS_INVALID_AMOUNT'
  | 'STARS_NETWORK_ERROR'
  | 'STARS_TIMEOUT'
  | 'STARS_SERVER_ERROR'
  | 'STARS_INVALID_RESPONSE'

/** Subset of `RequestInit` used by the invoice request. */
export interface StarsRequestInit {
  readonly method: 'POST'
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
  /** Aborted by the 8 s timeout of `requestStarsInvoice`. */
  readonly signal: AbortSignal
}

/**
 * Subset of `Response` the service reads. Describing it structurally keeps the
 * service testable with plain objects and free of DOM-only typings.
 */
export interface StarsResponse {
  readonly ok: boolean
  readonly status: number
  json(): Promise<unknown>
}

/** Minimal `fetch` surface; the real `fetch` is assignable to it. */
export type StarsFetch = (url: string, init: StarsRequestInit) => Promise<StarsResponse>

/**
 * The only part of `Telegram.WebApp` the donation flow touches. Telegram's own
 * typings are not installed (the mini app imports `@telegram-apps/sdk`), so the
 * global object is read structurally.
 */
export interface TelegramInvoiceWebApp {
  /** Raw `initData` string, forwarded to the invoice handler (often empty). */
  readonly initData?: string
  /**
   * Opens the native invoice sheet; newer clients also return a promise.
   *
   * Optional on purpose: older clients and partially initialized webviews
   * expose `initData` without `openInvoice`, which must not be mistaken for
   * "opened outside Telegram".
   */
  readonly openInvoice?: (invoiceUrl: string, callback?: (status: string) => void) => unknown
  /**
   * Hands a `https://t.me/…` link to the Telegram client. Used as the fallback
   * when the client has no `openInvoice`.
   */
  readonly openTelegramLink?: (url: string) => unknown
}

/** Shape of `window.Telegram` (only `WebApp` is used). */
export interface TelegramWebAppGlobal {
  readonly WebApp?: TelegramInvoiceWebApp
}
