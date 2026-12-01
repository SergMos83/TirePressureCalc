import {
  BIKE_TYPE_OPTIONS,
  DEFAULT_INPUT,
  DEFAULT_TIRE_WIDTH_UNIT,
  DEFAULT_USER_STORAGE,
  SURFACE_TYPE_OPTIONS,
  TIRE_WIDTH_UNIT_OPTIONS,
  TUBE_TYPE_OPTIONS,
  WHEEL_DIAMETER_OPTIONS,
} from '@/core/defaults'
import {
  CLOUD_STORAGE_VALUE_LIMIT_BYTES,
  clearCloudStorageItem,
  readCloudStorageItem,
  utf8ByteLength,
  writeCloudStorageItem,
} from '@/telegram/cloudStorage'
import type {
  BikeProfile,
  PressureUnit,
  TireWidthUnit,
  UserStorageSchema,
  WheelSpec,
} from '@/types/calculator'

/**
 * User data persistence.
 *
 * Inside Telegram the profile lives in Telegram CloudStorage (it follows the
 * user across devices); in a regular browser `localStorage` is used instead.
 * The API is Promise-based because CloudStorage is asynchronous, and all
 * reads/writes are defensive: storage may be unavailable (SDK not initialized,
 * private mode, quota exceeded, non-browser environment) and the stored JSON
 * may be corrupted.
 */

/** Versioned key: bump the suffix when the schema changes incompatibly. */
export const USER_STORAGE_KEY = 'tire_calc_user_data_v1'

/** Only this schema version is accepted by `loadUserData`. */
const SUPPORTED_STORAGE_VERSION = 1

const PRESSURE_UNITS: readonly PressureUnit[] = ['bar', 'psi']
const BIKE_TYPES = BIKE_TYPE_OPTIONS.map((option) => option.value)
const TUBE_TYPES = TUBE_TYPE_OPTIONS.map((option) => option.value)
const WHEEL_DIAMETERS = WHEEL_DIAMETER_OPTIONS.map((option) => option.value)
const SURFACE_TYPES = SURFACE_TYPE_OPTIONS.map((option) => option.value)
const TIRE_WIDTH_UNITS: readonly TireWidthUnit[] = TIRE_WIDTH_UNIT_OPTIONS.map(
  (option) => option.value,
)

/**
 * Loads the persisted profile, falling back to defaults on any problem.
 *
 * Telegram CloudStorage is read first; `localStorage` covers a regular browser
 * (and a Telegram client too old to support the cloud storage).
 */
export async function loadUserData(): Promise<UserStorageSchema> {
  try {
    const raw = (await readCloudStorageItem(USER_STORAGE_KEY)) ?? readLocalStorageItem()
    if (raw === null) {
      return cloneDefaultUserData()
    }

    const parsedJson: unknown = JSON.parse(raw)
    return parseUserStorage(parsedJson) ?? cloneDefaultUserData()
  } catch {
    return cloneDefaultUserData()
  }
}

/**
 * Persists the profile.
 *
 * Telegram CloudStorage wins when it is available and the payload fits its
 * per-value limit; otherwise `localStorage` receives the data. Failures are
 * swallowed: storage is best-effort.
 */
export async function saveUserData(data: UserStorageSchema): Promise<void> {
  let serialized: string
  try {
    serialized = JSON.stringify(data)
  } catch {
    return
  }

  // Telegram caps a single CloudStorage value at 4096 UTF-8 bytes, so a large
  // profile (many presets with Cyrillic names) may not fit there.
  const fitsCloudStorage = utf8ByteLength(serialized) <= CLOUD_STORAGE_VALUE_LIMIT_BYTES
  if (fitsCloudStorage) {
    if (await writeCloudStorageItem(USER_STORAGE_KEY, serialized)) {
      return
    }
  } else {
    // Drop the (now stale) cloud copy: `loadUserData` reads the cloud first, so
    // an outdated value there would shadow the newer local one.
    await clearCloudStorageItem(USER_STORAGE_KEY)
  }

  writeLocalStorageItem(serialized)
}

/** Reads the raw JSON from `localStorage`; `null` when unavailable or absent. */
function readLocalStorageItem(): string | null {
  const storage = getLocalStorage()
  if (storage === null) {
    return null
  }

  try {
    return storage.getItem(USER_STORAGE_KEY)
  } catch {
    return null
  }
}

/** Best-effort write to `localStorage`. */
function writeLocalStorageItem(serialized: string): void {
  const storage = getLocalStorage()
  if (storage === null) {
    return
  }

  try {
    storage.setItem(USER_STORAGE_KEY, serialized)
  } catch {
    // Quota exceeded / private mode — the app keeps working with in-memory state.
  }
}

/** Returns `localStorage` or `null` when it is inaccessible. */
function getLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') {
      return null
    }
    return window.localStorage
  } catch {
    return null
  }
}

/** Deep copy of the defaults, so callers can never mutate the shared constant. */
function cloneDefaultUserData(): UserStorageSchema {
  return {
    ...DEFAULT_USER_STORAGE,
    savedBikes: DEFAULT_USER_STORAGE.savedBikes.map((bike) => cloneBike(bike)),
  }
}

function cloneBike(bike: BikeProfile): BikeProfile {
  return {
    ...bike,
    frontWheel: { ...bike.frontWheel },
    rearWheel: { ...bike.rearWheel },
  }
}

/** Validates unknown JSON and rebuilds a clean `UserStorageSchema`. */
function parseUserStorage(value: unknown): UserStorageSchema | null {
  if (!isRecord(value) || value.version !== SUPPORTED_STORAGE_VERSION) {
    return null
  }

  const riderWeightKg = value.riderWeightKg
  if (!isPositiveNumber(riderWeightKg)) {
    return null
  }

  const preferredUnit = value.preferredUnit
  if (!isOneOf(PRESSURE_UNITS, preferredUnit)) {
    return null
  }

  const rawBikes: unknown = value.savedBikes
  if (!Array.isArray(rawBikes)) {
    return null
  }

  const bikes: readonly unknown[] = rawBikes
  const savedBikes: BikeProfile[] = []
  for (const rawBike of bikes) {
    // Older entries miss the ride-context fields; the profile weight is the sane fallback.
    const bike = parseBikeProfile(rawBike, riderWeightKg)
    if (bike !== null) {
      savedBikes.push(bike)
    }
  }

  const rawLastSelectedBikeId: unknown = value.lastSelectedBikeId
  const lastSelectedBikeId =
    typeof rawLastSelectedBikeId === 'string' ? rawLastSelectedBikeId : null

  // Added after the first release, so it is optional and safely migrated.
  const preferredTireWidthUnit = isOneOf(
    TIRE_WIDTH_UNITS,
    value.preferredTireWidthUnit,
  )
    ? value.preferredTireWidthUnit
    : DEFAULT_TIRE_WIDTH_UNIT

  return {
    version: SUPPORTED_STORAGE_VERSION,
    riderWeightKg,
    preferredUnit,
    preferredTireWidthUnit,
    savedBikes,
    lastSelectedBikeId,
  }
}

/**
 * Validates a saved bike. Required bike specs must be valid, while the ride
 * context (rider/gear weight, surface) falls back to defaults so presets saved
 * by earlier versions keep working.
 */
function parseBikeProfile(value: unknown, fallbackRiderWeightKg: number): BikeProfile | null {
  if (!isRecord(value)) {
    return null
  }

  const { id, name, bikeType, bikeWeightKg, frontWheel, rearWheel } = value
  if (typeof id !== 'string' || typeof name !== 'string') {
    return null
  }
  if (!isOneOf(BIKE_TYPES, bikeType)) {
    return null
  }
  if (!isNonNegativeNumber(bikeWeightKg)) {
    return null
  }

  const parsedFrontWheel = parseWheelSpec(frontWheel)
  const parsedRearWheel = parseWheelSpec(rearWheel)
  if (parsedFrontWheel === null || parsedRearWheel === null) {
    return null
  }

  const riderWeightKg = isPositiveNumber(value.riderWeightKg)
    ? value.riderWeightKg
    : fallbackRiderWeightKg
  const gearWeightKg = isNonNegativeNumber(value.gearWeightKg)
    ? value.gearWeightKg
    : DEFAULT_INPUT.gearWeightKg
  const surface = isOneOf(SURFACE_TYPES, value.surface) ? value.surface : DEFAULT_INPUT.surface

  return {
    id,
    name,
    bikeType,
    bikeWeightKg,
    frontWheel: parsedFrontWheel,
    rearWheel: parsedRearWheel,
    riderWeightKg,
    gearWeightKg,
    surface,
  }
}

function parseWheelSpec(value: unknown): WheelSpec | null {
  if (!isRecord(value)) {
    return null
  }

  const { diameter, tireWidthMm, tubeType, rimInnerWidthMm, casingType } = value
  if (!isOneOf(WHEEL_DIAMETERS, diameter)) {
    return null
  }
  if (!isPositiveNumber(tireWidthMm)) {
    return null
  }
  if (!isOneOf(TUBE_TYPES, tubeType)) {
    return null
  }

  const wheel: WheelSpec = { diameter, tireWidthMm, tubeType }
  if (isPositiveNumber(rimInnerWidthMm)) {
    wheel.rimInnerWidthMm = rimInnerWidthMm
  }
  if (typeof casingType === 'string') {
    wheel.casingType = casingType
  }
  return wheel
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPositiveNumber(value: unknown): value is number {
  return isNonNegativeNumber(value) && value > 0
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isOneOf<TValue extends string>(
  allowed: readonly TValue[],
  value: unknown,
): value is TValue {
  return typeof value === 'string' && allowed.some((candidate) => candidate === value)
}
