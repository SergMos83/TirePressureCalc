import {
  CASING_TYPE_OPTIONS,
  DEFAULT_ESTIMATE_RIM_INFLATION,
  DEFAULT_INFLATION_TEMP_C,
  DEFAULT_INPUT,
  DEFAULT_RIDE_PRIORITY,
  DEFAULT_RIDING_TEMP_C,
  DEFAULT_TIRE_WIDTH_UNIT,
  DEFAULT_USER_STORAGE,
  RIDE_PRIORITY_OPTIONS,
  RIM_MATERIAL_OPTIONS,
  RIM_TYPE_OPTIONS,
  TEMPERATURE_MAX_C,
  TEMPERATURE_MIN_C,
  TIRE_WIDTH_UNIT_OPTIONS,
  TUBE_TYPE_OPTIONS,
  WHEEL_DIAMETER_OPTIONS,
  getDefaultLuggageDistribution,
  getDefaultWheelSpec,
  normalizeBikeType,
  normalizeLuggageDistribution,
  normalizeMtbSuspension,
  resolveMtbSuspension,
  resolveSurfaceType,
} from '@/core/defaults'
import {
  getDefaultPressureUnitForLocale,
  isLocale,
  resolveLocale,
} from '@/core/i18n'
import {
  CLOUD_STORAGE_VALUE_LIMIT_BYTES,
  clearCloudStorageItem,
  readCloudStorageItem,
  utf8ByteLength,
  writeCloudStorageItem,
} from '@/telegram/cloudStorage'
import { getTelegramUserLanguageCode } from '@/telegram/webApp'
import type {
  BikeProfile,
  BikeType,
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
const TUBE_TYPES = TUBE_TYPE_OPTIONS.map((option) => option.value)
const WHEEL_DIAMETERS = WHEEL_DIAMETER_OPTIONS.map((option) => option.value)
const TIRE_WIDTH_UNITS: readonly TireWidthUnit[] = TIRE_WIDTH_UNIT_OPTIONS.map(
  (option) => option.value,
)
const RIM_TYPES = RIM_TYPE_OPTIONS.map((option) => option.value)
const RIM_MATERIALS = RIM_MATERIAL_OPTIONS.map((option) => option.value)
const CASING_TYPES = CASING_TYPE_OPTIONS.map((option) => option.value)
const RIDE_PRIORITIES = RIDE_PRIORITY_OPTIONS.map((option) => option.value)

/**
 * Loads the persisted profile, falling back to defaults on any problem.
 *
 * Telegram CloudStorage is read first; `localStorage` covers a regular browser
 * (and a Telegram client too old to support the cloud storage).
 *
 * The UI language is resolved here too: an explicitly saved `locale` wins,
 * otherwise the Telegram profile language decides (`resolveLocale()` of
 * `@/core/i18n`, `'en'` for anything unknown). A profile that never stored a
 * pressure unit receives the default of that language (bar in metric markets,
 * psi in the English-speaking and CJK ones).
 */
export async function loadUserData(): Promise<UserStorageSchema> {
  try {
    const raw = (await readCloudStorageItem(USER_STORAGE_KEY)) ?? readLocalStorageItem()
    if (raw === null) {
      return withResolvedLocale(cloneDefaultUserData())
    }

    const parsedJson: unknown = JSON.parse(raw)
    return withResolvedLocale(parseUserStorage(parsedJson) ?? cloneDefaultUserData())
  } catch {
    return withResolvedLocale(cloneDefaultUserData())
  }
}

/**
 * Fills in the language and — only when nothing was saved yet — its default
 * pressure unit. A stored unit is the rider's own choice and always wins.
 */
function withResolvedLocale(data: UserStorageSchema): UserStorageSchema {
  const locale = data.locale ?? resolveLocale(getTelegramUserLanguageCode())
  return {
    ...data,
    locale,
    preferredUnit: data.preferredUnit ?? getDefaultPressureUnitForLocale(locale),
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

  // Optional since the i18n work: a profile saved before it (or one carrying an
  // unknown unit) leaves the choice to `withResolvedLocale()`.
  const preferredUnit = isOneOf(PRESSURE_UNITS, value.preferredUnit)
    ? value.preferredUnit
    : undefined
  const locale = isLocale(value.locale) ? value.locale : undefined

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
    locale,
    savedBikes,
    lastSelectedBikeId,
  }
}

/**
 * Validates a saved bike. Required bike specs must be valid, while the ride
 * context (rider/gear weight, surface) falls back to defaults so presets saved
 * by earlier versions keep working. Legacy discipline names are migrated by
 * `normalizeBikeType()`, so only genuinely unknown bikes are dropped.
 */
function parseBikeProfile(value: unknown, fallbackRiderWeightKg: number): BikeProfile | null {
  if (!isRecord(value)) {
    return null
  }

  const { id, name, bikeWeightKg, frontWheel, rearWheel } = value
  if (typeof id !== 'string' || typeof name !== 'string') {
    return null
  }
  // Legacy discipline names ('tt_track' → 'tt', 'mtb' → 'mtb_trail') migrate.
  const bikeType = normalizeBikeType(value.bikeType)
  if (bikeType === null) {
    return null
  }
  if (!isNonNegativeNumber(bikeWeightKg)) {
    return null
  }

  const parsedFrontWheel = parseWheelSpec(frontWheel, bikeType)
  const parsedRearWheel = parseWheelSpec(rearWheel, bikeType)
  if (parsedFrontWheel === null || parsedRearWheel === null) {
    return null
  }

  const riderWeightKg = isPositiveNumber(value.riderWeightKg)
    ? value.riderWeightKg
    : fallbackRiderWeightKg
  const gearWeightKg = isNonNegativeNumber(value.gearWeightKg)
    ? value.gearWeightKg
    : DEFAULT_INPUT.gearWeightKg
  // Legacy surface keys ('tarmac', 'gravel', 'roots', 'snow_sand') migrate onto
  // the seven canonical surfaces; an unknown value falls back to the discipline
  // default, so a preset saved by an earlier release keeps its pressure class.
  const surface = resolveSurfaceType(value.surface, bikeType)
  // Added with the cargo/luggage work: older presets fall back to the discipline default.
  const luggageDistribution =
    normalizeLuggageDistribution(value.luggageDistribution) ??
    getDefaultLuggageDistribution(bikeType)

  // Pro-mode settings were added later, so they are optional and always migrated.
  const isProMode = value.isProMode === true
  // Step 7.4 renamed the stored `ridingGoal` key to `ridePriority`; the legacy
  // value is still read, so presets saved by earlier releases keep their toggle.
  const ridePriority = isOneOf(RIDE_PRIORITIES, value.ridePriority)
    ? value.ridePriority
    : isOneOf(RIDE_PRIORITIES, value.ridingGoal)
      ? value.ridingGoal
      : DEFAULT_RIDE_PRIORITY
  const inflationTempC = isTemperatureC(value.inflationTempC)
    ? value.inflationTempC
    : DEFAULT_INFLATION_TEMP_C
  const ridingTempC = isTemperatureC(value.ridingTempC) ? value.ridingTempC : DEFAULT_RIDING_TEMP_C
  // Added with the MTB frame-type toggle: a preset saved before it existed (or one
  // carrying an unknown value) falls back to the discipline default, and a non-MTB
  // bike simply has no frame choice.
  const mtbSuspension =
    resolveMtbSuspension(bikeType, normalizeMtbSuspension(value.mtbSuspension) ?? undefined) ??
    undefined
  // Added with the rim-inflation toggle: anything but a stored boolean keeps the
  // default (`true`), so presets saved by earlier releases keep calculating.
  const estimateRimInflation =
    typeof value.estimateRimInflation === 'boolean'
      ? value.estimateRimInflation
      : DEFAULT_ESTIMATE_RIM_INFLATION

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
    luggageDistribution,
    isProMode,
    ridePriority,
    inflationTempC,
    ridingTempC,
    mtbSuspension,
    estimateRimInflation,
  }
}

/**
 * Rebuilds a wheel spec.
 *
 * Required fields (diameter, width, tube type) must be valid, while the
 * Pro-mode fields added later fall back to the discipline defaults from
 * `getDefaultWheelSpec(bikeType)`. That covers presets stored before
 * `rimMaterial` existed (they load as `'alloy'`). The free-form `casingType`
 * string used by the first release is validated against the TPI buckets and
 * otherwise dropped.
 */
function parseWheelSpec(value: unknown, bikeType: BikeType): WheelSpec | null {
  if (!isRecord(value)) {
    return null
  }

  const { diameter, tireWidthMm, tubeType, rimInnerWidthMm, rimType, rimMaterial, casingType } =
    value
  if (!isOneOf(WHEEL_DIAMETERS, diameter)) {
    return null
  }
  if (!isPositiveNumber(tireWidthMm)) {
    return null
  }
  if (!isOneOf(TUBE_TYPES, tubeType)) {
    return null
  }

  const defaults = getDefaultWheelSpec(bikeType)
  return {
    diameter,
    tireWidthMm,
    tubeType,
    rimInnerWidthMm: isPositiveNumber(rimInnerWidthMm) ? rimInnerWidthMm : defaults.rimInnerWidthMm,
    rimType: isOneOf(RIM_TYPES, rimType) ? rimType : defaults.rimType,
    rimMaterial: isOneOf(RIM_MATERIALS, rimMaterial) ? rimMaterial : defaults.rimMaterial,
    casingType: isOneOf(CASING_TYPES, casingType) ? casingType : defaults.casingType,
  }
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

/** Temperatures may be negative (winter rides), so only the range is checked. */
function isTemperatureC(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= TEMPERATURE_MIN_C &&
    value <= TEMPERATURE_MAX_C
  )
}

function isOneOf<TValue extends string>(
  allowed: readonly TValue[],
  value: unknown,
): value is TValue {
  return typeof value === 'string' && allowed.some((candidate) => candidate === value)
}
