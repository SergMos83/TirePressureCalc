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
 * Language code of the Telegram user (`initDataUnsafe.user.language_code`).
 *
 * Read structurally, like the haptic bridge below: the SDK is initialized lazily
 * and a desktop browser has no `window.Telegram` at all. `undefined` means
 * "unknown" — outside Telegram, in an old client or with a malformed payload —
 * and `resolveLocale()` of `@/core/i18n` then falls back to English.
 */
export function getTelegramUserLanguageCode(): string | undefined {
  try {
    const scope = globalThis as unknown as {
      readonly Telegram?: {
        readonly WebApp?: {
          readonly initDataUnsafe?: { readonly user?: { readonly language_code?: unknown } }
        }
      }
    }
    const code: unknown = scope.Telegram?.WebApp?.initDataUnsafe?.user?.language_code
    return typeof code === 'string' && code !== '' ? code : undefined
  } catch {
    return undefined
  }
}

/** Structural view of `window.Telegram.WebApp.HapticFeedback`. */
interface TelegramHapticFeedback {
  readonly impactOccurred?: (style: HapticImpactStyle) => unknown
  readonly notificationOccurred?: (type: HapticNotificationType) => unknown
  readonly selectionChanged?: () => unknown
}

/**
 * Reads `window.Telegram.WebApp.HapticFeedback` structurally (`window` is not
 * typed here); `null` in a regular browser or an old client.
 */
function readNativeHaptics(): TelegramHapticFeedback | null {
  const scope = globalThis as unknown as {
    readonly Telegram?: {
      readonly WebApp?: { readonly HapticFeedback?: TelegramHapticFeedback }
    }
  }
  const haptics: unknown = scope.Telegram?.WebApp?.HapticFeedback
  if (typeof haptics !== 'object' || haptics === null) {
    return null
  }
  return haptics as TelegramHapticFeedback
}

/**
 * Safe helper around the native `window.Telegram?.WebApp?.HapticFeedback`
 * bridge: used when the SDK path is unavailable (not initialized, unsupported
 * `isSupported()` or a throwing SDK call) and a silent no-op everywhere else.
 * Never throws, never rejects.
 */
function triggerNativeHaptic(call: (haptics: TelegramHapticFeedback) => unknown): void {
  try {
    const haptics = readNativeHaptics()
    if (haptics === null) {
      return
    }
    const result = call(haptics)
    if (isPromiseLike(result)) {
      void Promise.resolve(result).catch(() => undefined)
    }
  } catch {
    // Haptics are a nice-to-have: never let them break the UI flow.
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
    if (hapticFeedback.isSupported() && hapticFeedback.impactOccurred.isAvailable()) {
      hapticFeedback.impactOccurred(style)
      return
    }
  } catch {
    // Fall through to the native bridge below.
  }
  triggerNativeHaptic((haptics) => haptics.impactOccurred?.(style))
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
    if (hapticFeedback.isSupported() && hapticFeedback.selectionChanged.isAvailable()) {
      hapticFeedback.selectionChanged()
      return
    }
  } catch {
    // Fall through to the native bridge below.
  }
  triggerNativeHaptic((haptics) => haptics.selectionChanged?.())
}

/**
 * Plays a "task finished" tactile notification (success / warning / error).
 *
 * Safe no-op outside Telegram, when haptics are unsupported or disabled, and
 * when the SDK is not initialized.
 */
export function triggerHapticNotification(type: HapticNotificationType = 'success'): void {
  try {
    if (hapticFeedback.isSupported() && hapticFeedback.notificationOccurred.isAvailable()) {
      hapticFeedback.notificationOccurred(type)
      return
    }
  } catch {
    // Fall through to the native bridge below.
  }
  triggerNativeHaptic((haptics) => haptics.notificationOccurred?.(type))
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

/** Structural view of the client API used by `openTelegramLink`. */
interface TelegramWebAppLinks {
  readonly openTelegramLink?: (url: string) => unknown
}

/**
 * Opens a `https://t.me/…` link inside the Telegram client.
 *
 * `@telegram-apps/sdk` v3 ships no link helper, so the client method is called
 * directly (Telegram's own `WebApp.openTelegramLink`); a plain desktop browser —
 * or a client that throws — falls back to a new tab. Never throws: a link that
 * cannot be opened must not break the calculator.
 */
export function openTelegramLink(url: string): void {
  const target = url.trim()
  if (target === '') {
    return
  }

  try {
    const webApp = readTelegramWebApp()
    if (webApp !== null && typeof webApp.openTelegramLink === 'function') {
      const result: unknown = webApp.openTelegramLink(target)
      if (isPromiseLike(result)) {
        // Newer clients return a promise; the UI never waits for the navigation.
        void Promise.resolve(result).catch(() => undefined)
      }
      return
    }
  } catch {
    // Fall through to the plain new-tab path below.
  }

  openInNewTab(target)
}

/** Reads `window.Telegram.WebApp` structurally (`window` is not typed here). */
function readTelegramWebApp(): TelegramWebAppLinks | null {
  const scope = globalThis as unknown as {
    readonly Telegram?: { readonly WebApp?: TelegramWebAppLinks }
  }
  const webApp: unknown = scope.Telegram?.WebApp
  if (typeof webApp !== 'object' || webApp === null) {
    return null
  }
  return webApp as TelegramWebAppLinks
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const then = (value as { then?: unknown }).then
  return typeof then === 'function'
}

/** Desktop / outside-Telegram path: a normal new tab, no opener access. */
function openInNewTab(url: string): void {
  if (typeof window === 'undefined') {
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}


