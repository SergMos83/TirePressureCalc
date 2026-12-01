import {
  BIKE_TYPE_OPTIONS,
  DEFAULT_INPUT,
  DEFAULT_USER_STORAGE,
  SURFACE_TYPE_OPTIONS,
  TUBE_TYPE_OPTIONS,
  WHEEL_DIAMETER_OPTIONS,
} from '@/core/defaults'
import type {
  BikeProfile,
  PressureUnit,
  UserStorageSchema,
  WheelSpec,
} from '@/types/calculator'

/**
 * User data persistence (Stage 1: `localStorage`).
 *
 * The API is intentionally async and Promise-based so that a Telegram
 * CloudStorage implementation can replace it later without changing call sites.
 * All reads/writes are defensive: storage may be unavailable (private mode,
 * quota exceeded, non-browser environment) and stored JSON may be corrupted.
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

/** Loads the persisted profile, falling back to defaults on any problem. */
export async function loadUserData(): Promise<UserStorageSchema> {
  const storage = getLocalStorage()
  if (storage === null) {
    return cloneDefaultUserData()
  }

  try {
    const raw = storage.getItem(USER_STORAGE_KEY)
    if (raw === null) {
      return cloneDefaultUserData()
    }

    const parsedJson: unknown = JSON.parse(raw)
    return parseUserStorage(parsedJson) ?? cloneDefaultUserData()
  } catch {
    return cloneDefaultUserData()
  }
}

/** Persists the profile. Failures are swallowed: storage is best-effort. */
export async function saveUserData(data: UserStorageSchema): Promise<void> {
  const storage = getLocalStorage()
  if (storage === null) {
    return
  }

  try {
    storage.setItem(USER_STORAGE_KEY, JSON.stringify(data))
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

  return {
    version: SUPPORTED_STORAGE_VERSION,
    riderWeightKg,
    preferredUnit,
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
