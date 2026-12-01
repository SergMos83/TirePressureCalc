import { cloudStorage } from '@telegram-apps/sdk'

/**
 * Telegram CloudStorage access (thin, typed wrappers).
 *
 * `@telegram-apps/sdk` may only be imported in `src/telegram` (see `.clinerules`
 * §3), so `@/services/storage` talks to the cloud storage through these
 * functions. Every call degrades to a no-op outside Telegram: the caller then
 * falls back to `localStorage`.
 */

/**
 * Hard limit Telegram applies to a single CloudStorage value.
 *
 * The platform counts UTF-8 **bytes**, not characters, which matters for the
 * Cyrillic bike names: each Russian letter takes 2 bytes once serialized.
 */
export const CLOUD_STORAGE_VALUE_LIMIT_BYTES = 4096

/** `true` when the app runs inside Telegram and CloudStorage can be used. */
export function isCloudStorageAvailable(): boolean {
  try {
    return (
      cloudStorage.isSupported() &&
      cloudStorage.getItem.isAvailable() &&
      cloudStorage.setItem.isAvailable()
    )
  } catch {
    // Environment unknown / SDK not initialized — treat as unsupported.
    return false
  }
}

/**
 * Reads a value from the Telegram cloud storage.
 *
 * @returns The stored string, or `null` when the key is missing (the SDK
 * resolves missing keys to `""`), empty, unavailable or failed.
 */
export async function readCloudStorageItem(key: string): Promise<string | null> {
  try {
    if (!isCloudStorageAvailable()) {
      return null
    }
    const value = await cloudStorage.getItem(key)
    return value === '' ? null : value
  } catch {
    return null
  }
}

/**
 * Writes a value to the Telegram cloud storage.
 *
 * @returns `true` only when the value was actually saved.
 */
export async function writeCloudStorageItem(key: string, value: string): Promise<boolean> {
  try {
    if (!isCloudStorageAvailable()) {
      return false
    }
    await cloudStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/**
 * UTF-8 byte length of a string, mirroring what Telegram counts against
 * `CLOUD_STORAGE_VALUE_LIMIT_BYTES`.
 */
export function utf8ByteLength(value: string): number {
  let bytes = 0
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0
    if (codePoint <= 0x7f) {
      bytes += 1
    } else if (codePoint <= 0x7ff) {
      bytes += 2
    } else if (codePoint <= 0xffff) {
      bytes += 3
    } else {
      bytes += 4
    }
  }
  return bytes
}

/**
 * Removes a value from the Telegram cloud storage.
 *
 * Used when the payload no longer fits the cloud (see `saveUserData`), so a
 * stale cloud copy can never shadow the newer local one.
 *
 * @returns `true` only when the value was actually removed.
 */
export async function clearCloudStorageItem(key: string): Promise<boolean> {
  try {
    if (!isCloudStorageAvailable() || !cloudStorage.deleteItem.isAvailable()) {
      return false
    }
    await cloudStorage.deleteItem(key)
    return true
  } catch {
    return false
  }
}
