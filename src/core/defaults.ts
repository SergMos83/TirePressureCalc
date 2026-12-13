import {
  DEFAULT_LOCALE,
  getTranslations,
  type BikeTypeGroupId,
  type Locale,
} from '@/core/i18n'
import type {
  BikeType,
  CalculatorMode,
  CasingType,
  CalculationInput,
  LuggageDistribution,
  MtbSuspension,
  ProSettings,
  RidePriority,
  RimMaterial,
  RimType,
  SurfaceType,
  TireWidthUnit,
  TubeType,
  UserStorageSchema,
  WheelDiameter,
  WheelSpec,
} from '@/types/calculator'

/**
 * Default values and select options for the tire pressure calculator.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no Telegram SDK. It is
 * also the single source of truth for the Pro-mode dictionaries (rim profile,
 * casing weave density, ride priority) and for the per-bike wheel presets that
 * keep older Stage-1 callers valid.
 *
 * Option labels now come from the translation dictionaries of `@/core/i18n`:
 * every `get*Options(locale)` builder returns captions of that language, while
 * the exported `*_OPTIONS` constants keep the default (Russian) labels for the
 * validation sets and the older callers.
 */

/** Select option for a bike type. */
export interface BikeTypeOption {
  value: BikeType
  label: string
}

/** One localized `{ value, label }` option. */
interface LabelOption<TValue extends string> {
  readonly value: TValue
  readonly label: string
}

/** Maps a value list onto localized labels of the same dictionary. */
function toOptions<TValue extends string>(
  values: readonly TValue[],
  labels: Readonly<Record<TValue, string>>,
): LabelOption<TValue>[] {
  return values.map((value) => ({ value, label: labels[value] }))
}

/**
 * Disciplines offered by Basic mode — the five everyday categories.
 *
 * Everything else stays one tap away in Pro mode. The MTB slot is the
 * cross-country preset (`'mtb_xc'`) — the firm, supportive everyday trail
 * baseline — while the softer `'mtb_trail'` / `'mtb_enduro'` / `'mtb_dh'`
 * presets live in Pro mode. Floatation riding is a Basic need, so the fat bike
 * is part of the short list (and `'mud_snow_sand'` is part of the shared
 * `SURFACE_TYPE_OPTIONS`, visible in both modes).
 */
export const BASIC_BIKE_TYPES: readonly BikeType[] = [
  'road',
  'gravel',
  'mtb_xc',
  'fat',
  'city',
]

/**
 * All 17 disciplines in display order.
 *
 * The order matches `BIKE_TYPE_GROUPS`, so the flat list (Basic mode, storage
 * validation, share summary labels) and the grouped Pro selector stay in sync.
 */
const BIKE_TYPE_VALUES: readonly BikeType[] = [
  // Road & track
  'road',
  'tt',
  'track',
  // Gravel & cyclocross
  'gravel',
  'cyclocross',
  // MTB (XC is the standard baseline, trail/enduro/DH are the softer Pro presets)
  'mtb_xc',
  'mtb_trail',
  'mtb_enduro',
  'mtb_dh',
  // Extreme / trick
  'bmx_race',
  'bmx_park',
  'dirt',
  // Other
  'fat',
  'folding',
  'city',
  'touring',
  'cargo',
]

/**
 * All 17 disciplines in display order, captioned in the given language.
 *
 * The order matches `BIKE_TYPE_GROUPS`, so the flat list (Basic mode, storage
 * validation, share summary labels) and the grouped Pro selector stay in sync.
 */
export function getBikeTypeOptions(
  isProMode = true,
  currentBikeType?: BikeType,
  locale: Locale = DEFAULT_LOCALE,
): BikeTypeOption[] {
  const labels = getTranslations(locale).bikeTypes
  if (isProMode) {
    return toOptions(BIKE_TYPE_VALUES, labels)
  }

  // Basic mode only offers the five core categories, but the active selection is
  // always kept, so a stored TT or BMX preset is never silently replaced.
  const basicOptions = toOptions(BASIC_BIKE_TYPES, labels)
  if (currentBikeType !== undefined && !BASIC_BIKE_TYPES.some((type) => type === currentBikeType)) {
    basicOptions.push({ value: currentBikeType, label: labels[currentBikeType] })
  }
  return basicOptions
}

/** Default-locale discipline list (storage validation and older callers). */
export const BIKE_TYPE_OPTIONS: BikeTypeOption[] = getBikeTypeOptions()

/**
 * Label of every discipline, keyed by `BikeType`, in the default language.
 *
 * Derived from the value list, so a label is written exactly once — in the
 * dictionary of `@/core/i18n`.
 */
export const BIKE_TYPE_LABELS: Record<BikeType, string> = buildLabelMap(BIKE_TYPE_OPTIONS)

/** Definition of one Pro-mode discipline category. */
export interface BikeTypeGroupDefinition {
  readonly id: BikeTypeGroupId
  readonly values: readonly BikeType[]
}

/**
 * `<optgroup>` categories of the Pro-mode discipline selector.
 *
 * Values are validated against `BIKE_TYPE_OPTIONS` by `getBikeTypeGroups()`.
 */
const BIKE_TYPE_GROUP_DEFS: readonly BikeTypeGroupDefinition[] = [
  { id: 'road_track', values: ['road', 'tt', 'track'] },
  { id: 'gravel_cross', values: ['gravel', 'cyclocross'] },
  { id: 'mtb', values: ['mtb_xc', 'mtb_trail', 'mtb_enduro', 'mtb_dh'] },
  { id: 'extreme', values: ['bmx_race', 'bmx_park', 'dirt'] },
  { id: 'other', values: ['fat', 'folding', 'city', 'touring', 'cargo'] },
]

/** Default-locale category captions (older callers / documentation). */
export const BIKE_TYPE_GROUPS: readonly {
  readonly label: string
  readonly values: readonly BikeType[]
}[] = BIKE_TYPE_GROUP_DEFS.map((group) => ({
  label: getTranslations(DEFAULT_LOCALE).bikeTypeGroups[group.id],
  values: group.values,
}))

/**
 * Legacy discipline names stored by earlier releases.
 *
 * They are no longer `BikeType` members, so both `@/services/storage` and the
 * form normalize them through `normalizeBikeType()`.
 */
const LEGACY_BIKE_TYPE_ALIASES: Readonly<Record<string, BikeType>> = {
  tt_track: 'tt',
  mtb: 'mtb_trail',
}

/**
 * Discipline emoji used by the shareable summary (`@/core/shareSummary`).
 *
 * One glanceable pictogram per discipline, so a pasted calculation reads well
 * in a cycling chat before the numbers are even parsed.
 */
export const BIKE_TYPE_EMOJI: Record<BikeType, string> = {
  road: '🚴‍♂️',
  tt: '⏱️',
  track: '🏟️',
  gravel: '🌲',
  cyclocross: '🍂',
  mtb_xc: '🚵‍♂️',
  mtb_trail: '⛰️',
  mtb_enduro: '🛡️',
  mtb_dh: '🪨',
  bmx_race: '🏁',
  bmx_park: '🛹',
  dirt: '💥',
  fat: '❄️',
  folding: '🧳',
  city: '🚲',
  touring: '🎒',
  cargo: '📦',
}

/** Luggage distributions, in display order. */
const LUGGAGE_DISTRIBUTION_VALUES: readonly LuggageDistribution[] = [
  'bikepacking',
  'rear_rack',
  'full_touring',
  'front_cargo',
]

/**
 * Luggage distribution options: where the extra mass actually sits.
 *
 * The label tells the rider which setup it describes; the axle split itself
 * lives in `@/core/calculator` next to the physics.
 */
export function getLuggageDistributionOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: LuggageDistribution; label: string }[] {
  return toOptions(LUGGAGE_DISTRIBUTION_VALUES, getTranslations(locale).luggage)
}

/** Default-locale luggage distribution options (validation / older callers). */
export const LUGGAGE_DISTRIBUTION_OPTIONS: { value: LuggageDistribution; label: string }[] =
  getLuggageDistributionOptions()

/** Label of every luggage distribution in the default language. */
export const LUGGAGE_DISTRIBUTION_LABELS: Record<LuggageDistribution, string> = buildLabelMap(
  LUGGAGE_DISTRIBUTION_OPTIONS,
)

/**
 * Luggage position assumed for a discipline before the rider picks one.
 *
 * A touring bike is normally ridden with rear panniers, a cargo bike carries its
 * load on the front platform, and everything else defaults to bikepacking,
 * which spreads the weight over both axles.
 */
export function getDefaultLuggageDistribution(bikeType: BikeType): LuggageDistribution {
  if (bikeType === 'touring') {
    return 'rear_rack'
  }
  if (bikeType === 'cargo') {
    return 'front_cargo'
  }
  return 'bikepacking'
}

/**
 * Normalizes a raw (stored) luggage distribution.
 *
 * Returns `null` for anything unknown, so both the storage layer and the
 * calculator can fall back to `getDefaultLuggageDistribution()`.
 */
export function normalizeLuggageDistribution(value: unknown): LuggageDistribution | null {
  if (typeof value !== 'string') {
    return null
  }
  const known = LUGGAGE_DISTRIBUTION_OPTIONS.find((option) => option.value === value)
  return known?.value ?? null
}

/**
 * Maps a raw (possibly legacy) discipline name to a current `BikeType`.
 *
 * `'tt_track'` → `'tt'` and `'mtb'` → `'mtb_trail'`, so presets saved by older
 * releases keep loading. Returns `null` for anything else, which lets the
 * storage layer drop only the invalid entries instead of the whole profile.
 */
export function normalizeBikeType(value: unknown): BikeType | null {
  if (typeof value !== 'string') {
    return null
  }
  const known = BIKE_TYPE_OPTIONS.find((option) => option.value === value)
  if (known !== undefined) {
    return known.value
  }
  return LEGACY_BIKE_TYPE_ALIASES[value] ?? null
}

/** `<optgroup>` ready shape of the Pro-mode selector. */
export interface BikeTypeOptionGroup {
  readonly label: string
  readonly options: readonly BikeTypeOption[]
}

/**
 * Grouped discipline list for the Pro-mode `<select>`.
 *
 * Every discipline appears exactly once; groups with no known values are
 * dropped instead of rendering an empty `<optgroup>`.
 */
export function getBikeTypeGroups(locale: Locale = DEFAULT_LOCALE): BikeTypeOptionGroup[] {
  const dict = getTranslations(locale)
  return BIKE_TYPE_GROUP_DEFS.map((group) => ({
    label: dict.bikeTypeGroups[group.id],
    options: toOptions(group.values, dict.bikeTypes),
  })).filter((group) => group.options.length > 0)
}

/** Builds a `Record<Value, label>` from an option list (single source of truth). */
function buildLabelMap<TValue extends string>(
  options: readonly { readonly value: TValue; readonly label: string }[],
): Record<TValue, string> {
  const labels = {} as Record<TValue, string>
  for (const option of options) {
    labels[option.value] = option.label
  }
  return labels
}

/**
 * The four MTB disciplines — the only ones with a frame-type choice.
 *
 * Cross-country bikes are the hardtails, trail / enduro / downhill bikes ship as
 * full-suspension, and no other discipline (gravel, fat bike, city …) has a rear
 * shock to configure.
 */
export const MTB_DISCIPLINES: readonly BikeType[] = [
  'mtb_xc',
  'mtb_trail',
  'mtb_enduro',
  'mtb_dh',
]

/** Frame types of the four MTB disciplines, in display order. */
const MTB_SUSPENSION_VALUES: readonly MtbSuspension[] = ['hardtail', 'full_suspension']

/** Segmented `Хардтейл` / `Двухподвес` control of the Pro section. */
export function getMtbSuspensionOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: MtbSuspension; label: string }[] {
  return toOptions(MTB_SUSPENSION_VALUES, getTranslations(locale).mtbSuspension)
}

/** Default-locale frame-type options (validation / older callers). */
export const MTB_SUSPENSION_OPTIONS: { value: MtbSuspension; label: string }[] =
  getMtbSuspensionOptions()

/** Label of every frame type in the default language. */
export const MTB_SUSPENSION_LABELS: Record<MtbSuspension, string> = buildLabelMap(
  MTB_SUSPENSION_OPTIONS,
)

/** True for `'mtb_xc'` / `'mtb_trail'` / `'mtb_enduro'` / `'mtb_dh'`. */
export function isMtbDiscipline(bikeType: BikeType): boolean {
  return MTB_DISCIPLINES.some((mtbBikeType) => mtbBikeType === bikeType)
}

/**
 * Frame type assumed for a discipline before the rider picks one.
 *
 * Cross-country is the hardtail discipline (rigid rear triangle, steeper
 * geometry), while trail, enduro and downhill bikes are ridden with a rear
 * shock. Returns `null` for every non-MTB discipline, which has no such choice.
 */
export function getDefaultMtbSuspension(bikeType: BikeType | undefined): MtbSuspension | null {
  if (bikeType === undefined || !isMtbDiscipline(bikeType)) {
    return null
  }
  return bikeType === 'mtb_xc' ? 'hardtail' : 'full_suspension'
}

/**
 * Normalizes a raw (stored) frame type.
 *
 * Returns `null` for anything unknown, so the storage layer and the form can
 * fall back to `getDefaultMtbSuspension()` instead of trusting stored text.
 */
export function normalizeMtbSuspension(value: unknown): MtbSuspension | null {
  if (typeof value !== 'string') {
    return null
  }
  const known = MTB_SUSPENSION_OPTIONS.find((option) => option.value === value)
  return known?.value ?? null
}

/**
 * Effective frame type of a setup.
 *
 * An explicit, valid value wins (the rider's choice); otherwise the discipline
 * default applies. A non-MTB bike always resolves to `null`, i.e. "no
 * adjustment", which keeps the field harmless for every other discipline.
 */
export function resolveMtbSuspension(
  bikeType: BikeType,
  value: MtbSuspension | undefined,
): MtbSuspension | null {
  const fallback = getDefaultMtbSuspension(bikeType)
  if (fallback === null) {
    return null
  }
  return normalizeMtbSuspension(value) ?? fallback
}

/** The seven canonical surfaces, in display order. */
const SURFACE_TYPE_VALUES: readonly SurfaceType[] = [
  'dry_asphalt',
  'wet_asphalt',
  'cobbles',
  'gravel_light',
  'gravel_rough',
  'mtb_trail',
  'mud_snow_sand',
]

/**
 * Riding-surface options — the seven canonical surfaces of the app, in display
 * order (smooth → rough → floatation), captioned in the given language.
 *
 * They replace the ten overlapping Stage-1 / Pro-mode entries: `dry_asphalt`
 * absorbs the smooth-tarmac option, `gravel_light` the generic gravel one,
 * `mtb_trail` the roots one, and the floatation surface now covers mud as well.
 * Stored presets are migrated by `normalizeSurface()`.
 */
export function getSurfaceTypeOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: SurfaceType; label: string }[] {
  return toOptions(SURFACE_TYPE_VALUES, getTranslations(locale).surfaces)
}

/** Default-locale surface options (validation / older callers). */
export const SURFACE_TYPE_OPTIONS: { value: SurfaceType; label: string }[] =
  getSurfaceTypeOptions()

/** Label of every surface in the default language. */
export const SURFACE_TYPE_LABELS: Record<SurfaceType, string> = buildLabelMap(SURFACE_TYPE_OPTIONS)

/** Surface assumed when nothing else is known: dry, smooth tarmac. */
export const DEFAULT_SURFACE_TYPE: SurfaceType = 'dry_asphalt'

/**
 * Surface keys stored by earlier releases.
 *
 * They are no longer `SurfaceType` members, so both `@/services/storage` and the
 * form normalize them through `normalizeSurface()`: `'tarmac'` → `'dry_asphalt'`,
 * `'gravel'` → `'gravel_light'`, `'roots'` → `'mtb_trail'` and `'snow_sand'` →
 * `'mud_snow_sand'`. Each target carries the same (or the closest) physics
 * multiplier, so a saved bike keeps its pressures.
 */
const LEGACY_SURFACE_ALIASES: Readonly<Record<string, SurfaceType>> = {
  tarmac: 'dry_asphalt',
  gravel: 'gravel_light',
  roots: 'mtb_trail',
  snow_sand: 'mud_snow_sand',
}

/**
 * Maps a raw (possibly legacy) surface key to a canonical `SurfaceType`.
 *
 * Returns `null` for anything unknown, which lets the storage layer fall back to
 * the discipline default instead of dropping the whole profile.
 */
export function normalizeSurface(value: unknown): SurfaceType | null {
  if (typeof value !== 'string') {
    return null
  }
  const known = SURFACE_TYPE_OPTIONS.find((option) => option.value === value)
  if (known !== undefined) {
    return known.value
  }
  return LEGACY_SURFACE_ALIASES[value] ?? null
}

/**
 * Surface a discipline is normally ridden on before the rider picks one.
 *
 * A gravel bike spends its time on light gravel/dirt, a cyclocross race is a mud
 * race (so the discipline's 33–35 mm casing starts on `'mud_snow_sand'`), the
 * four MTB presets ride trail and roots, and a fat bike exists for snow and sand.
 * Everything else is a tarmac-first discipline.
 */
export function getDefaultSurfaceType(bikeType: BikeType): SurfaceType {
  switch (bikeType) {
    case 'gravel':
      return 'gravel_light'
    case 'cyclocross':
      return 'mud_snow_sand'
    case 'mtb_xc':
    case 'mtb_trail':
    case 'mtb_enduro':
    case 'mtb_dh':
      return 'mtb_trail'
    case 'dirt':
      return 'gravel_light'
    case 'fat':
      return 'mud_snow_sand'
    default:
      return DEFAULT_SURFACE_TYPE
  }
}

/**
 * Effective surface of a setup: a valid (or legacy) stored value wins, otherwise
 * the discipline default applies — the same defensive rule the other optional
 * fields follow.
 */
export function resolveSurfaceType(value: unknown, bikeType: BikeType): SurfaceType {
  return normalizeSurface(value) ?? getDefaultSurfaceType(bikeType)
}

/** Tube / mounting types, in display order. */
const TUBE_TYPE_VALUES: readonly TubeType[] = [
  'tubes',
  'tubeless',
  'tubeless_insert',
  'tubular',
]

/** Select option for a tube type (inner tube, tubeless, tubeless + insert). */
export function getTubeTypeOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: TubeType; label: string }[] {
  return toOptions(TUBE_TYPE_VALUES, getTranslations(locale).tubeTypes)
}

/** Default-locale tube options (validation / older callers). */
export const TUBE_TYPE_OPTIONS: { value: TubeType; label: string }[] = getTubeTypeOptions()

/** Wheel diameters, in display order. */
const WHEEL_DIAMETER_VALUES: readonly WheelDiameter[] = [
  '700c',
  '650b',
  '32',
  '29',
  '27.5',
  '26',
  '24',
  '20',
  '16',
]

/**
 * Select option for a wheel diameter.
 *
 * The list is shared by every discipline: the big names first (700c/650b, the
 * bonus 32"), then the MTB sizes (29"/27.5"/26"), then the small wheels
 * (24" BMX/cargo, 20" BMX/cargo/folding and the 16" Brompton-style folding
 * wheel). Which of them makes sense is decided by the discipline preset.
 */
export function getWheelDiameterOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: WheelDiameter; label: string }[] {
  return toOptions(WHEEL_DIAMETER_VALUES, getTranslations(locale).wheelDiameters)
}

/** Default-locale wheel sizes (validation / older callers). */
export const WHEEL_DIAMETER_OPTIONS: { value: WheelDiameter; label: string }[] =
  getWheelDiameterOptions()

/** Tire width units, in display order. */
const TIRE_WIDTH_UNIT_VALUES: readonly TireWidthUnit[] = ['mm', 'in']

/** Toggle option for the tire width unit (`мм` / `дюймы` in Russian). */
export function getTireWidthUnitOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: TireWidthUnit; label: string }[] {
  return toOptions(TIRE_WIDTH_UNIT_VALUES, getTranslations(locale).tireWidthUnits)
}

/** Default-locale width-unit toggle options. */
export const TIRE_WIDTH_UNIT_OPTIONS: { value: TireWidthUnit; label: string }[] =
  getTireWidthUnitOptions()

/** Tire width unit shown on first launch (the stored width itself is always mm). */
export const DEFAULT_TIRE_WIDTH_UNIT: TireWidthUnit = 'mm'

/** ETRTO rim profiles, in display order. */
const RIM_TYPE_VALUES: readonly RimType[] = ['hooked', 'hookless']

/** ETRTO rim profile options — hookless rims carry a hard 5.0 bar limit. */
export function getRimTypeOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: RimType; label: string }[] {
  return toOptions(RIM_TYPE_VALUES, getTranslations(locale).rimTypes)
}

/** Default-locale rim profile options (validation / older callers). */
export const RIM_TYPE_OPTIONS: { value: RimType; label: string }[] = getRimTypeOptions()

/** Rim materials, in display order. */
const RIM_MATERIAL_VALUES: readonly RimMaterial[] = ['alloy', 'carbon']

/** Rim material options — carbon rims run slightly less pressure. */
export function getRimMaterialOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: RimMaterial; label: string }[] {
  return toOptions(RIM_MATERIAL_VALUES, getTranslations(locale).rimMaterials)
}

/** Default-locale rim material options (validation / older callers). */
export const RIM_MATERIAL_OPTIONS: { value: RimMaterial; label: string }[] =
  getRimMaterialOptions()

/** Casing weave density buckets, in display order. */
const CASING_TYPE_VALUES: readonly CasingType[] = ['race', 'standard', 'reinforced']

/** Casing weave density options, labeled with the TPI bucket they represent. */
export function getCasingTypeOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: CasingType; label: string }[] {
  return toOptions(CASING_TYPE_VALUES, getTranslations(locale).casings)
}

/** Default-locale casing options (validation / older callers). */
export const CASING_TYPE_OPTIONS: { value: CasingType; label: string }[] =
  getCasingTypeOptions()

/** Ride priorities, in display order (comfort → balance → speed). */
const RIDE_PRIORITY_VALUES: readonly RidePriority[] = ['comfort', 'balance', 'speed']

/**
 * Ride priority options: comfort, the neutral balance and maximum rolling speed.
 *
 * The labels carry the effect of the multiplier so the long-form list explains
 * itself; the segmented Pro toggle uses `getRidePriorityShortOptions()`.
 */
export function getRidePriorityOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: RidePriority; label: string }[] {
  return toOptions(RIDE_PRIORITY_VALUES, getTranslations(locale).ridePriorities)
}

/** Compact labels of the 3-segment ride priority toggle of the Pro section. */
export function getRidePriorityShortOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: RidePriority; label: string }[] {
  return toOptions(RIDE_PRIORITY_VALUES, getTranslations(locale).ridePrioritiesShort)
}

/** Default-locale long-form priorities (validation / older callers). */
export const RIDE_PRIORITY_OPTIONS: { value: RidePriority; label: string }[] =
  getRidePriorityOptions()

/** Default-locale compact priorities of the segmented toggle. */
export const RIDE_PRIORITY_SHORT_OPTIONS: { value: RidePriority; label: string }[] =
  getRidePriorityShortOptions()

/** Calculator modes, in display order. */
const CALCULATOR_MODE_VALUES: readonly CalculatorMode[] = ['basic', 'pro']

/** Segmented `Базовый` / `Pro` switch shown at the top of the form. */
export function getCalculatorModeOptions(
  locale: Locale = DEFAULT_LOCALE,
): { value: CalculatorMode; label: string }[] {
  return toOptions(CALCULATOR_MODE_VALUES, getTranslations(locale).calculatorModes)
}

/** Default-locale mode switch options. */
export const CALCULATOR_MODE_OPTIONS: { value: CalculatorMode; label: string }[] =
  getCalculatorModeOptions()

/** Rim profile used when nothing else is specified. */
export const DEFAULT_RIM_TYPE: RimType = 'hooked'

/** Rim material used when nothing else is specified. */
export const DEFAULT_RIM_MATERIAL: RimMaterial = 'alloy'

/** Casing class used when nothing else is specified. */
export const DEFAULT_CASING_TYPE: CasingType = 'standard'

/** Ride priority used by default: the neutral `balance` (`1.00×`) multiplier. */
export const DEFAULT_RIDE_PRIORITY: RidePriority = 'balance'

/**
 * Rim-width ballooning is estimated by default: the entered width is the
 * nominal casing width, which a wider rim expands and a narrower one pinches
 * (see `@/core/calculator`). A rider who measured the mounted casing with a
 * caliper switches the Pro-mode toggle off instead, and the calculation then
 * uses that width directly.
 */
export const DEFAULT_ESTIMATE_RIM_INFLATION = true

/** Pro mode is opt-in; Stage-1 screens keep running on the classic fields. */
export const DEFAULT_IS_PRO_MODE = false

/** Ambient °C assumed when the tires are pumped. */
export const DEFAULT_INFLATION_TEMP_C = 20

/** Riding °C assumed by default — equal to the inflation one, so no correction. */
export const DEFAULT_RIDING_TEMP_C = 20

/** Plausible temperature window in °C; keeps Charles's Law away from absolute zero. */
export const TEMPERATURE_MIN_C = -60
export const TEMPERATURE_MAX_C = 100

/**
 * Window of the temperature steppers in the UI. Narrower than the model window
 * above, because -40 °C / +60 °C covers every real ride and keeps the `−` / `+`
 * taps useful.
 */
export const TEMPERATURE_INPUT_MIN_C = -40
export const TEMPERATURE_INPUT_MAX_C = 60

/** Step of the temperature steppers (5 °C: one tap = one realistic weather shift). */
export const TEMPERATURE_STEP_C = 5

/**
 * Weight limits of the form (and of the physics engine).
 *
 * They cover heavy riders (up to 200 kg), loaded touring/cargo bikes (up to
 * 45 kg bike) and full expedition luggage (up to 150 kg of gear).
 */
export const MIN_RIDER_WEIGHT_KG = 30
export const MAX_RIDER_WEIGHT_KG = 200
export const MIN_BIKE_WEIGHT_KG = 5
export const MAX_BIKE_WEIGHT_KG = 45
export const MIN_LUGGAGE_WEIGHT_KG = 0
export const MAX_LUGGAGE_WEIGHT_KG = 150

/** Sensible inner rim width window for the Pro-mode rim stepper, in mm. */
export const RIM_INNER_WIDTH_MIN_MM = 13
export const RIM_INNER_WIDTH_MAX_MM = 105

/** Rim width stepper increment in mm. */
export const RIM_INNER_WIDTH_STEP_MM = 1

/** Neutral Pro-mode settings: balance priority, no temperature compensation. */
export const DEFAULT_PRO_SETTINGS: ProSettings = {
  isProMode: DEFAULT_IS_PRO_MODE,
  ridePriority: DEFAULT_RIDE_PRIORITY,
  inflationTempC: DEFAULT_INFLATION_TEMP_C,
  ridingTempC: DEFAULT_RIDING_TEMP_C,
  estimateRimInflation: DEFAULT_ESTIMATE_RIM_INFLATION,
}

/** Tire/rim numbers of a discipline preset (rim profile and material are fixed). */
interface WheelPreset {
  readonly diameter: WheelDiameter
  readonly tireWidthMm: number
  readonly tubeType: TubeType
  readonly rimInnerWidthMm: number
  /** Casing class override (defaults to `DEFAULT_CASING_TYPE`). */
  readonly casingType?: CasingType
}

/**
 * Realistic out-of-the-box wheel per discipline.
 *
 * Rim widths follow current practice: 19 mm for road/TT/track/city, 21 mm for
 * cyclocross and touring, 24 mm for gravel, 25–30 mm for MTB, 22 mm for BMX and
 * a very wide 80 mm for fat bikes, so the rim-width correction in
 * `@/core/calculator` starts from a sensible baseline. BMX and cargo bikes keep
 * their 20" wheels; cargo bikes ship with a wide, reinforced tire because they
 * carry up to 150 kg of load. A folding bike rides 20" wheels with a ~45 mm
 * balloon (Schwalbe Big Apple / Marathon class) — the 16" Brompton-style wheel
 * is one step away in `getTireWidthForWheelDiameter()`.
 */
const WHEEL_PRESETS: Record<BikeType, WheelPreset> = {
  road: { diameter: '700c', tireWidthMm: 28, tubeType: 'tubes', rimInnerWidthMm: 19 },
  tt: { diameter: '700c', tireWidthMm: 25, tubeType: 'tubular', rimInnerWidthMm: 19 },
  track: { diameter: '700c', tireWidthMm: 23, tubeType: 'tubular', rimInnerWidthMm: 19 },
  gravel: { diameter: '700c', tireWidthMm: 40, tubeType: 'tubeless', rimInnerWidthMm: 24 },
  cyclocross: { diameter: '700c', tireWidthMm: 33, tubeType: 'tubeless', rimInnerWidthMm: 21 },
  mtb_xc: { diameter: '29', tireWidthMm: 55, tubeType: 'tubeless', rimInnerWidthMm: 25 },
  mtb_trail: { diameter: '29', tireWidthMm: 60, tubeType: 'tubeless', rimInnerWidthMm: 30 },
  mtb_enduro: { diameter: '29', tireWidthMm: 63, tubeType: 'tubeless', rimInnerWidthMm: 30 },
  mtb_dh: { diameter: '29', tireWidthMm: 63, tubeType: 'tubeless', rimInnerWidthMm: 30 },
  // 20" race BMX runs a narrow, high-pressure slick; park/street a wide tire.
  bmx_race: {
    diameter: '20',
    tireWidthMm: 44,
    tubeType: 'tubes',
    rimInnerWidthMm: 22,
    casingType: 'race',
  },
  bmx_park: { diameter: '20', tireWidthMm: 60, tubeType: 'tubes', rimInnerWidthMm: 22 },
  dirt: { diameter: '26', tireWidthMm: 57, tubeType: 'tubes', rimInnerWidthMm: 25 },
  fat: { diameter: '26', tireWidthMm: 100, tubeType: 'tubeless', rimInnerWidthMm: 80 },
  folding: { diameter: '20', tireWidthMm: 45, tubeType: 'tubes', rimInnerWidthMm: 19 },
  city: { diameter: '700c', tireWidthMm: 40, tubeType: 'tubes', rimInnerWidthMm: 19 },
  touring: { diameter: '700c', tireWidthMm: 42, tubeType: 'tubes', rimInnerWidthMm: 21 },
  // Cargo bikes: 20" wheels, wide tire, narrow-but-sturdy rim, reinforced casing.
  cargo: {
    diameter: '20',
    tireWidthMm: 55,
    tubeType: 'tubes',
    rimInnerWidthMm: 25,
    casingType: 'reinforced',
  },
}

/**
 * Complete default wheel for a discipline.
 *
 * Always returns a fresh object (never a shared reference), so callers can
 * patch/spread it safely. Legacy discipline names are normalized first, and an
 * unknown bike type falls back to the road preset.
 */
export function getDefaultWheelSpec(bikeType: BikeType): WheelSpec {
  const normalizedBikeType = normalizeBikeType(bikeType) ?? 'road'
  const preset = WHEEL_PRESETS[normalizedBikeType] ?? WHEEL_PRESETS.road
  return {
    diameter: preset.diameter,
    tireWidthMm: preset.tireWidthMm,
    tubeType: preset.tubeType,
    rimInnerWidthMm: preset.rimInnerWidthMm,
    rimType: DEFAULT_RIM_TYPE,
    rimMaterial: DEFAULT_RIM_MATERIAL,
    casingType: preset.casingType ?? DEFAULT_CASING_TYPE,
  }
}

/**
 * Tire width implied by a wheel size change, or `null` when the wheel size does
 * not imply a different casing.
 *
 * Only a folding bike resizes its tire: a 16" Brompton-style wheel takes ~35 mm
 * where the 20" balloon runs ~45 mm, because the frame clearance is tiny. Every
 * other discipline keeps the width the rider entered, so 29" → 27.5" on a MTB
 * never rewrites the casing.
 */
export function getTireWidthForWheelDiameter(
  bikeType: BikeType,
  diameter: WheelDiameter,
): number | null {
  if (bikeType !== 'folding') {
    return null
  }
  return FOLDING_TIRE_WIDTH_BY_DIAMETER[diameter] ?? null
}

/** The two folding wheel sizes and the balloon each of them accepts. */
const FOLDING_TIRE_WIDTH_BY_DIAMETER: Partial<Record<WheelDiameter, number>> = {
  '16': 35,
  '20': 45,
}

/** Standard road preset shown on first launch. */
export const DEFAULT_INPUT: CalculationInput = {
  riderWeightKg: 75,
  gearWeightKg: 0,
  surface: DEFAULT_SURFACE_TYPE,
  luggageDistribution: getDefaultLuggageDistribution('road'),
  ...DEFAULT_PRO_SETTINGS,
  bike: {
    bikeType: 'road',
    bikeWeightKg: 9,
    frontWheel: getDefaultWheelSpec('road'),
    rearWheel: getDefaultWheelSpec('road'),
  },
}

/**
 * Initial shape of the persisted user profile (Telegram CloudStorage).
 *
 * `preferredUnit` and `locale` are left unset on purpose: `loadUserData()`
 * resolves them from the saved profile or the Telegram language, so a fresh
 * English-speaking user starts in psi and a German one in bar.
 */
export const DEFAULT_USER_STORAGE: UserStorageSchema = {
  version: 1,
  riderWeightKg: 75,
  preferredTireWidthUnit: DEFAULT_TIRE_WIDTH_UNIT,
  savedBikes: [],
  lastSelectedBikeId: null,
}
