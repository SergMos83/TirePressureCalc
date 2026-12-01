import { init, isTMA, miniApp, viewport } from '@telegram-apps/sdk'

/**
 * Telegram Mini App bootstrap.
 *
 * This is the only layer allowed to import `@telegram-apps/sdk` (see
 * `.clinerules` §3): components and hooks must go through these thin wrappers.
 *
 * The app is also usable in a regular desktop browser, so the environment is
 * detected first and every SDK call is guarded — a failure here must never break
 * the calculator.
 */

/** Guards against double initialization (React StrictMode runs effects twice). */
let hasInitialized = false

/**
 * Detects and initializes the Telegram Mini App environment once.
 *
 * @returns `true` when running inside Telegram and the SDK was initialized.
 */
export function initTelegramWebApp(): boolean {
  if (hasInitialized || typeof window === 'undefined') {
    return false
  }
  hasInitialized = true

  try {
    if (!isTMA()) {
      return false
    }
    init()
  } catch {
    return false
  }

  try {
    if (miniApp.mountSync.isAvailable()) {
      miniApp.mountSync()
    }
    if (miniApp.ready.isAvailable()) {
      miniApp.ready()
    }
    if (viewport.mount.isAvailable()) {
      void Promise.resolve(viewport.mount()).catch(() => undefined)
    }
    if (viewport.expand.isAvailable()) {
      viewport.expand()
    }
  } catch {
    // Partial initialization is acceptable: the calculator works without it.
  }

  return true
}
