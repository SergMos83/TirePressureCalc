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
 * Plays the short "selection changed" tactile tick used by segmented toggles
 * (mode switch, riding goal, bike type).
 *
 * Safe no-op outside Telegram, when haptics are unsupported or disabled, and
 * when the SDK is not initialized.
 */
export function triggerHapticSelection(): void {
  try {
    if (!hapticFeedback.isSupported() || !hapticFeedback.selectionChanged.isAvailable()) {
      return
    }
    hapticFeedback.selectionChanged()
  } catch {
    // Haptics are a nice-to-have: never let them break the UI flow.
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

/**
 * Copies text to the clipboard.
 *
 * `navigator.clipboard` is missing in a few older Android WebViews and rejects
 * when the call is not treated as user activation, so a hidden `textarea` +
 * `document.execCommand('copy')` fallback is kept. The returned promise always
 * resolves (never rejects) — `false` just means "show a warning to the user".
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined') {
    return false
  }

  const clipboard: Clipboard | undefined = navigator.clipboard
  if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Fall through to the synchronous fallback below.
    }
  }

  return copyWithTextareaFallback(text)
}

/**
 * Legacy path: a temporarily appended, off-screen `textarea`. Its styles are
 * inline because the node only exists for the duration of the copy and must be
 * invisible regardless of the page CSS (it cannot use Tailwind classes).
 */
function copyWithTextareaFallback(text: string): boolean {
  if (typeof document === 'undefined' || document.body === null) {
    return false
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.setAttribute('aria-hidden', 'true')
  textarea.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;'

  document.body.appendChild(textarea)

  try {
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}


