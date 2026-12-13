/**
 * Shared domain types for the tire pressure calculator.
 *
 * Pure type module (see `.clinerules` §3): type declarations only — no runtime
 * code, no React, no DOM, no Telegram SDK.
 */

/**
 * Cycling discipline the setup is intended for (17 members, grouped by the
 * Pro-mode selector).
 *
 * `'mtb_xc'` is the everyday MTB baseline: it is the discipline Basic mode
 * offers and the firmest of the four MTB presets. `'mtb_trail'`,
 * `'mtb_enduro'` and `'mtb_dh'` stay Pro-mode presets that trade pressure for
 * grip and impact absorption, in that order.
 *
 * Legacy Stage-1 names (`'tt_track'`, `'mtb'`) are no longer union members:
 * `normalizeBikeType()` from `@/core/defaults` migrates them to `'tt'` /
 * `'mtb_trail'` while loading, so stored presets keep working.
 */
export type BikeType =
  // Road & track
  | 'road'
  | 'tt'
  | 'track'
  // Gravel & cyclocross
  | 'gravel'
  | 'cyclocross'
  // MTB (XC is the standard baseline, trail/enduro/DH are the softer Pro presets)
  | 'mtb_xc'
  | 'mtb_trail'
  | 'mtb_enduro'
  | 'mtb_dh'
  // Extreme / trick
  | 'bmx_race'
  | 'bmx_park'
  | 'dirt'
  // Other
  | 'fat'
  | 'folding'
  | 'city'
  | 'touring'
  | 'cargo'

/**
 * How the luggage (`gearWeightKg`) mass is split between the two axles.
 *
 * Bikepacking spreads the load over frame, bars and seatpost, a rear rack loads
 * the rear wheel almost exclusively, and a front platform/cargo box pushes the
 * mass onto the front wheel.
 */
export type LuggageDistribution = 'bikepacking' | 'rear_rack' | 'full_touring' | 'front_cargo'

/**
 * Riding surface, the main driver of the pressure adjustment — seven canonical
 * options, in display order (see `SURFACE_TYPE_OPTIONS` in `@/core/defaults`).
 *
 * The Stage-1 / Pro-mode vocabulary overlapped (`'tarmac'` vs `'dry_asphalt'`,
 * `'gravel'` vs `'gravel_light'`, `'roots'` vs `'mtb_trail'`, `'snow_sand'` vs a
 * surface that was missing mud), so the ten old keys were consolidated into
 * these seven:
 *
 *   - `dry_asphalt`  — smooth/dry tarmac (absorbs `'tarmac'`)
 *   - `wet_asphalt`  — wet tarmac
 *   - `cobbles`      — cobblestones / paving tiles
 *   - `gravel_light` — light gravel / dirt (absorbs `'gravel'`)
 *   - `gravel_rough` — coarse gravel
 *   - `mtb_trail`    — MTB trail / roots (absorbs `'roots'`)
 *   - `mud_snow_sand`— mud, snow and sand (absorbs `'snow_sand'`, adds mud)
 *
 * The legacy keys are no longer union members: `normalizeSurface()` from
 * `@/core/defaults` migrates them while loading, so presets stored by earlier
 * releases keep working.
 */
export type SurfaceType =
  | 'dry_asphalt'
  | 'wet_asphalt'
  | 'cobbles'
  | 'gravel_light'
  | 'gravel_rough'
  | 'mtb_trail'
  | 'mud_snow_sand'

/**
 * How the tire is mounted on the rim.
 *
 * `'tubes'` / `'tubeless'` / `'tubular'` are the Stage-1 members (kept for
 * stored presets); `'tubeless_insert'` adds a foam insert to a tubeless setup.
 */
export type TubeType = 'tubes' | 'tubeless' | 'tubular' | 'tubeless_insert'

/** ETRTO rim profile: hookless rims are limited to a hard 5.0 bar maximum. */
export type RimType = 'hooked' | 'hookless'

/** Casing weave density bucket (TPI): race 120+, standard 60–120, reinforced 27–60. */
export type CasingType = 'race' | 'standard' | 'reinforced'

/** Rim material: carbon rims are radially stiffer, so they need less pressure. */
export type RimMaterial = 'alloy' | 'carbon'

/**
 * MTB frame type: a hardtail has a rigid rear triangle, a full-suspension frame
 * absorbs a part of the impact.
 *
 * Only the four MTB disciplines (`mtb_xc`, `mtb_trail`, `mtb_enduro`, `mtb_dh`)
 * read it — for every other bike the field is meaningless and ignored. The
 * discipline-aware defaults (`'hardtail'` for cross-country, `'full_suspension'`
 * for trail / enduro / DH) live in `@/core/defaults`; the physics adjustment is
 * in `@/core/calculator`.
 */
export type MtbSuspension = 'hardtail' | 'full_suspension'

/**
 * Ride priority of the Pro-mode toggle, three positions.
 *
 * `'balance'` (`1.00×`) is the neutral, calibrated baseline and the only value
 * Basic mode can calculate with; `'comfort'` (`0.93×`, −7 %) trades pressure for
 * vibration damping and grip on rough terrain; `'speed'` (`1.07×`, +7 %) adds
 * pressure for lower rolling resistance and sharper cornering, and on dry tarmac
 * it also drops the carbon-rim comfort discount so a stiff carbon wheel keeps
 * its full tarmac pressure. The multipliers and the safety clamps live in
 * `@/core/calculator`.
 */
export type RidePriority = 'comfort' | 'balance' | 'speed'

/**
 * UI complexity of the form: `'basic'` shows one wheel setup, `'pro'` unlocks
 * every Pro-mode control. Presentation only — the physics model is shared.
 */
export type CalculatorMode = 'basic' | 'pro'

/** Which wheel of the bike a control edits. */
export type WheelPosition = 'front' | 'rear'

/**
 * Wheel diameter designation (ISO/ETRTO colloquial names).
 *
 * `'16'` is the small Brompton-style folding wheel (349 mm bead seat), `'20'`
 * the BMX / cargo / folding balloon wheel (406 mm) and `'32'` the bonus
 * oversized MTB/gravel wheel (686 mm). The wheel factor in
 * `@/core/calculator` scales the pressure with the air volume each of them
 * carries at an equal tire width.
 */
export type WheelDiameter =
  | '700c'
  | '650b'
  | '32'
  | '29'
  | '27.5'
  | '26'
  | '24'
  | '20'
  | '16'

/** Unit used to display the calculated pressure. */
export type PressureUnit = 'bar' | 'psi'

/**
 * UI language of the app.
 *
 * Declared here (next to the other domain strings) so `UserStorageSchema` stays
 * dependency-free; `@/core/i18n` re-exports it together with the dictionaries
 * and the `LOCALE_OPTIONS` captions.
 */
export type Locale = 'ru' | 'en' | 'de' | 'fr' | 'es' | 'it' | 'zh' | 'ja' | 'ko'

/** Unit used to enter / display the tire width (stored value is always mm). */
export type TireWidthUnit = 'mm' | 'in'

/**
 * Single wheel (tire + rim) description.
 *
 * Every Pro-mode field is required, but `getDefaultWheelSpec(bikeType)` from
 * `@/core/defaults` produces a complete, realistic spec, so callers never have
 * to assemble one by hand.
 */
export interface WheelSpec {
  diameter: WheelDiameter
  tireWidthMm: number
  tubeType: TubeType
  /** Inner rim width in mm — drives the effective tire volume correction. */
  rimInnerWidthMm: number
  /** ETRTO rim profile — hookless rims get a hard 5.0 bar cap. */
  rimType: RimType
  /** Rim material — carbon is radially stiffer and runs ~3.5 % lower pressure. */
  rimMaterial: RimMaterial
  /** Casing weave density bucket (TPI class). */
  casingType: CasingType
}

/** Everything Pro mode owns: ride priority, temperatures and the rim estimate. */
export interface ProSettings {
  isProMode: boolean
  /** Comfort / balance / speed toggle — always `'balance'` outside Pro mode. */
  ridePriority: RidePriority
  /** Ambient °C when the tires are pumped. */
  inflationTempC: number
  /** Expected °C while riding. */
  ridingTempC: number
  /**
   * Whether the rim widens the casing (`true`, default) or the entered width is
   * the caliper-measured width of the mounted tire (`false`). Always `true`
   * outside Pro mode, because the toggle only exists there.
   */
  estimateRimInflation: boolean
}

/** A complete, persistable bike setup together with its ride context. */
export interface BikeProfile {
  id: string
  name: string
  bikeType: BikeType
  bikeWeightKg: number
  frontWheel: WheelSpec
  rearWheel: WheelSpec
  /** Rider weight kept with the preset, so selecting it restores the whole form. */
  riderWeightKg: number
  gearWeightKg: number
  surface: SurfaceType
  /** How the luggage weight is split between the axles (see `CalculationInput`). */
  luggageDistribution?: LuggageDistribution
  /** Optional Pro-mode settings stored with the preset (see `CalculationInput`). */
  isProMode?: boolean
  /**
   * Ride priority stored with the preset. Presets saved before Step 7.4 stored
   * it as `ridingGoal`; `@/services/storage` migrates that legacy key.
   */
  ridePriority?: RidePriority
  inflationTempC?: number
  ridingTempC?: number
  /**
   * MTB frame type stored with the preset. Presets saved before it existed (and
   * every non-MTB preset) load with the discipline default, see
   * `resolveMtbSuspension()` in `@/core/defaults`.
   */
  mtbSuspension?: MtbSuspension
  /**
   * Rim-inflation toggle (`true` by default). A preset saved before the toggle
   * existed loads with `true`, see `resolveProSettings()` in
   * `@/core/inputState`.
   */
  estimateRimInflation?: boolean
}

/** Calculation-relevant subset of a preset (no identity, no ride context). */
export type BikeSetup = Pick<BikeProfile, 'bikeType' | 'bikeWeightKg' | 'frontWheel' | 'rearWheel'>

/** Everything needed to run the pressure calculation. */
export interface CalculationInput {
  riderWeightKg: number
  /** Luggage / gear mass in kg, split over the axles by `luggageDistribution`. */
  gearWeightKg: number
  /** Bike setup without identity fields — a calculation does not need them. */
  bike: BikeSetup
  surface: SurfaceType
  /**
   * Where the luggage sits (`'rear_rack'` by default for touring, `'front_cargo'`
   * for cargo bikes and `'bikepacking'` for everything else). It only matters
   * while `gearWeightKg > 0`.
   */
  luggageDistribution?: LuggageDistribution
  /**
   * MTB frame type. A hardtail (`'hardtail'`) has no shock, so its rigid rear
   * triangle takes ~5 % more dynamic load than the calibrated full-suspension
   * baseline and its steeper geometry shifts the rider slightly forward; a
   * full-suspension frame (`'full_suspension'`) is the baseline. Only the four MTB
   * disciplines read the field, and
   * `resolveMtbSuspension()` in `@/core/defaults` supplies the discipline default
   * when it is missing.
   */
  mtbSuspension?: MtbSuspension
  /**
   * @deprecated Superseded by `inflationTempC` / `ridingTempC`; kept so older
   * callers keep compiling. The engine no longer reads it.
   */
  temperatureC?: number
  /**
   * Whether the Pro-mode controls are shown. Every Pro setting below has a
   * neutral default, so both modes share one physics model — the flag only
   * decides whether the Pro overrides may apply.
   */
  isProMode?: boolean
  /**
   * Comfort / balance / speed priority — defaults to `'balance'` (neutral
   * `1.00×` multiplier) and is forced to `'balance'` while `isProMode` is not
   * `true`, so Basic mode can never calculate with a hidden priority.
   */
  ridePriority?: RidePriority
  /** Ambient °C when the tires are pumped — defaults to `20`. */
  inflationTempC?: number
  /** Expected °C while riding — defaults to `20` (no compensation). */
  ridingTempC?: number
  /**
   * Whether the rim width widens the casing (`true`, default) or the entered
   * tire width is the caliper-measured width of the mounted tire (`false`):
   * with `false` the engine skips the rim-ballooning correction and uses
   * `W_eff = W_nom` directly, whatever the rim width.
   */
  estimateRimInflation?: boolean
}

/** Pressure of one wheel in both units. */
export interface WheelPressure {
  bar: number
  psi: number
}

/**
 * Calculated pressure for both wheels plus the Pro-mode diagnostics.
 *
 * `calculateTirePressure` always fills every field in; they stay optional so a
 * result assembled elsewhere (or by an older caller) remains valid.
 */
export interface PressureResult {
  front: WheelPressure
  rear: WheelPressure
  /** Target pressure was clamped to the hookless 5.0 bar limit. */
  frontHooklessLimited?: boolean
  rearHooklessLimited?: boolean
  /**
   * Target pressure was clamped to `maximumPressureBar(tireWidthMm)` — the
   * pressure capacity of a casing that wide (see `@/core/calculator`).
   */
  frontMaxWidthCeilingApplied?: boolean
  rearMaxWidthCeilingApplied?: boolean
  /** Either wheel had to be clamped to its per-width capacity ceiling. */
  maxWidthCeilingApplied?: boolean
  /** Inflating and riding temperatures differ enough to matter. */
  hasSignificantTempDiff?: boolean
  /** Gauge pressure to set at the inflation temperature (Charles's Law). */
  frontInflationBar?: number
  frontInflationPsi?: number
  rearInflationBar?: number
  rearInflationPsi?: number
  /**
   * Extra watts lost in the `'comfort'` priority versus the neutral `'balance'`
   * one (`0` for `'balance'` and `'speed'`).
   */
  comfortWattDelta?: number
  /**
   * Effective air-chamber width of each wheel after the rim correction, in mm
   * and rounded to `0.1` mm. It equals the nominal width when
   * `estimateRimInflation` is `false` (caliper-measured mode).
   */
  effectiveFrontWidthMm?: number
  effectiveRearWidthMm?: number
}

/** Shape persisted in Telegram CloudStorage. */
export interface UserStorageSchema {
  version: number
  riderWeightKg: number
  /**
   * Display unit of the pressure.
   *
   * Optional because it is resolved on load: an explicit saved choice wins,
   * otherwise the default of the resolved locale applies
   * (`getDefaultPressureUnitForLocale()` in `@/core/i18n`).
   */
  preferredUnit?: PressureUnit
  /** Optional: profiles stored before this field existed fall back to `'mm'`. */
  preferredTireWidthUnit?: TireWidthUnit
  /**
   * UI language picked by the rider. `undefined` means "not chosen yet": the
   * Telegram profile language (`language_code`) decides instead.
   */
  locale?: Locale
  savedBikes: BikeProfile[]
  lastSelectedBikeId: string | null
}
