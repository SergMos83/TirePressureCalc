import type { TelemetryEventPayload, TelegramTelemetryWebApp } from '@/types/telemetry'

/**
 * Fire-and-forget analytics for the VeloGarage backend: no `await`, every
 * failure is swallowed, and an unconfigured `VITE_API_BASE_URL` disables it.
 */

const APP_OPEN_KEY = 'pressure:app_open_sent'

/** Base URL without a trailing slash; `''` when the build has none. */
function readApiBaseUrl(): string {
  try {
    const value: unknown = import.meta.env.VITE_API_BASE_URL
    return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : ''
  } catch {
    return ''
  }
}

/** `window.Telegram.WebApp` read structurally (this layer imports no SDK). */
function readWebApp(): TelegramTelemetryWebApp | null {
  const scope = globalThis as unknown as { Telegram?: { WebApp?: TelegramTelemetryWebApp } }
  const webApp: unknown = scope.Telegram?.WebApp
  return typeof webApp === 'object' && webApp !== null ? (webApp as TelegramTelemetryWebApp) : null
}

/** `app_open` is reported once per browser session, not per render/reload. */
function isFirstAppOpenOfSession(): boolean {
  try {
    if (globalThis.sessionStorage.getItem(APP_OPEN_KEY) === '1') return false
    globalThis.sessionStorage.setItem(APP_OPEN_KEY, '1')
  } catch {
    // Storage blocked (private mode): report without deduplication.
  }
  return true
}

/** Reports a funnel event; never throws and never blocks the caller. */
export function trackPressureEvent(eventName: string, meta: Record<string, unknown> = {}): void {
  const apiBaseUrl = readApiBaseUrl()
  if (apiBaseUrl === '' || (eventName === 'app_open' && !isFirstAppOpenOfSession())) return
  const webApp = readWebApp()
  const userId = webApp?.initDataUnsafe?.user?.id
  const initData = typeof webApp?.initData === 'string' ? webApp.initData : ''
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (initData.trim() !== '') headers['x-telegram-init-data'] = initData
  const payload: TelemetryEventPayload = {
    app_name: 'pressure',
    event_name: eventName,
    meta,
    ...(typeof userId === 'number' ? { user_id: userId } : {}),
  }
  try {
    void fetch(`${apiBaseUrl}/api/v1/events`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Offline / cold start / blocked request: telemetry must not touch the UI.
  }
}
