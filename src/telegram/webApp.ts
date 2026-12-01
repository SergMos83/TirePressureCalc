import { hapticFeedback, init, isTMA, miniApp, themeParams, viewport } from '@telegram-apps/sdk'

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

/** Impact styles exposed by the app (a subset of the SDK ones). */
export type HapticImpactStyle = 'light' | 'medium' | 'heavy'

/** Notification types exposed by the app (a subset of the SDK ones). */
export type HapticNotificationType = 'success' | 'warning' | 'error'

/** Guards against double initialization (React StrictMode runs effects twice). */
let hasInitialized = false

/**
 * Detects and initializes the Telegram Mini App environment once.
 *
 * Also mounts the theme parameters and binds them as `--tg-theme-*` CSS
 * variables, so the UI can follow Telegram's light/dark palette.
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
    mountInterface()
  } catch {
    // Partial initialization is acceptable: the calculator works without it.
  }

  return true
}

/**
 * Mounts the SDK components used by the app: the mini app itself, the viewport
 * and the theme. Everything is re-checked with `isAvailable()` because support
 * depends on the Telegram client version.
 */
function mountInterface(): void {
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

  // Theme: mount restores the current palette, binding publishes it as CSS
  // variables on <html> (`--tg-theme-bg-color`, `--tg-theme-text-color`, ...).
  // The variables are kept in sync by the SDK until the app is closed.
  if (themeParams.mountSync.isAvailable()) {
    themeParams.mountSync()
  }
  if (themeParams.bindCssVars.isAvailable()) {
    themeParams.bindCssVars()
  }
}

/**
 * Plays a short tactile "impact" (e.g. a stepper click).
 *
 * Safe no-op outside Telegram, when haptics are unsupported or disabled, and
 * when the SDK is not initialized.
 */
export function triggerHapticImpact(style: HapticImpactStyle = 'light'): void {
  try {
    if (!hapticFeedback.isSupported() || !hapticFeedback.impactOccurred.isAvailable()) {
      return
    }
    hapticFeedback.impactOccurred(style)
  } catch {
    // Haptics are a nice-to-have: never let them break the calculation flow.
  }
}

/**
 * Plays a "task finished" tactile notification (success / warning / error).
 *
 * Safe no-op outside Telegram, when haptics are unsupported or disabled, and
 * when the SDK is not initialized.
 */
export function triggerHapticNotification(type: HapticNotificationType = 'success'): void {
  try {
    if (!hapticFeedback.isSupported() || !hapticFeedback.notificationOccurred.isAvailable()) {
      return
    }
    hapticFeedback.notificationOccurred(type)
  } catch {
    // Haptics are a nice-to-have: never let them break the calculation flow.
  }
}

