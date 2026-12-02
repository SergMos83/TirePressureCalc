/**
 * Static application metadata.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no Telegram SDK.
 */
export const APP_TITLE = 'Tire Pressure Calc'

/** Bot that hosts the mini app; it is also the feedback receiver. */
export const BOT_USERNAME = 'BikeTPCbot'

/**
 * Deep link that opens the bot and sends `/start feedback` — the payload is the
 * documented `t.me/<bot>?start=<payload>` form, which the webhook turns into the
 * force-reply feedback prompt (see `server/feedback.ts`).
 */
export const FEEDBACK_BOT_URL = `https://t.me/${BOT_USERNAME}?start=feedback`
