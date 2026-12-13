/**
 * Wire format of the VeloGarage product-analytics events.
 *
 * The payload is deliberately tiny: one funnel step of the `pressure` Mini App
 * plus the Telegram user id (when the client exposes one) and free-form `meta`.
 */

/** Telegram user id forwarded as `user_id`; omitted outside Telegram. */
export type TelemetryUserId = number

/** Body of `POST /api/v1/events`. */
export interface TelemetryEventPayload {
  readonly app_name: 'pressure'
  readonly event_name: string
  readonly user_id?: TelemetryUserId
  readonly meta: Record<string, unknown>
}

/** Structural view of `window.Telegram.WebApp` — only what the tracker reads. */
export interface TelegramTelemetryWebApp {
  readonly initData?: string
  readonly initDataUnsafe?: {
    readonly user?: {
      readonly id?: TelemetryUserId
    }
  }
}
