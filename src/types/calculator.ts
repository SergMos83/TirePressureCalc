/**
 * Shared domain types for the tire pressure calculator.
 *
 * Pure type module (see `.clinerules` §3): type declarations only — no runtime
 * code, no React, no DOM, no Telegram SDK.
 */

/**
 * Cycling discipline the setup is intended for (16 members, grouped by the
 * Pro-mode selector).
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
  // MTB
  | 'mtb_xc'
  | 'mtb_trail'
  | 'mtb_enduro'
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
 * Riding surface, the main driver of the pressure adjustment.
 *
 * The first four members are the Stage-1 vocabulary kept for backward
 * compatibility with already stored presets; the rest are the finer Pro-mode
 * set (including floatation surfaces such as `'snow_sand'`).
 */
export type SurfaceType =
  | 'dry_asphalt'
  | 'wet_asphalt'
  | 'gravel'
  | 'roots'
  | 'tarmac'
  | 'cobbles'
  | 'gravel_light'
  | 'gravel_rough'
  | 'mtb_trail'
  | 'snow_sand'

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
 * Rider priority, three positions.
 *
 * `'balance'` is the neutral default, `'comfort'` trades ~7 % pressure for grip
 * and vibration damping, `'speed'` adds ~5 % for maximum rolling efficiency on
 * firm surfaces.
 */
export type RidingGoal = 'comfort' | 'balance' | 'speed'

/**
 * UI complexity of the form: `'basic'` shows one wheel setup, `'pro'` unlocks
 * every Pro-mode control. Presentation only — the physics model is shared.
 */
export type CalculatorMode = 'basic' | 'pro'

/** Which wheel of the bike a control edits. */
export type WheelPosition = 'front' | 'rear'

/** Wheel diameter designation (ISO/ETRTO colloquial names). */
export type WheelDiameter = '700c' | '650b' | '32' | '29' | '27.5' | '26' | '24' | '20'

/** Unit used to display the calculated pressure. */
export type PressureUnit = 'bar' | 'psi'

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

/** Everything Pro mode owns: goal plus the two ambient temperatures. */
export interface ProSettings {
  isProMode: boolean
  ridingGoal: RidingGoal
  /** Ambient °C when the tires are pumped. */
  inflationTempC: number
  /** Expected °C while riding. */
  ridingTempC: number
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
  ridingGoal?: RidingGoal
  inflationTempC?: number
  ridingTempC?: number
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
   * @deprecated Superseded by `inflationTempC` / `ridingTempC`; kept so older
   * callers keep compiling. The engine no longer reads it.
   */
  temperatureC?: number
  /**
   * Whether the Pro-mode controls are shown. Presentation flag only: every Pro
   * setting below has a neutral default, so both modes share one physics model.
   */
  isProMode?: boolean
  /** Speed vs. comfort priority — defaults to `'balance'` (neutral multiplier). */
  ridingGoal?: RidingGoal
  /** Ambient °C when the tires are pumped — defaults to `20`. */
  inflationTempC?: number
  /** Expected °C while riding — defaults to `20` (no compensation). */
  ridingTempC?: number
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
  /** Inflating and riding temperatures differ enough to matter. */
  hasSignificantTempDiff?: boolean
  /** Gauge pressure to set at the inflation temperature (Charles's Law). */
  frontInflationBar?: number
  frontInflationPsi?: number
  rearInflationBar?: number
  rearInflationPsi?: number
  /**
   * Extra watts lost in `'comfort'` mode versus the neutral `'balance'` goal
   * (`0` for `'balance'` and `'speed'`).
   */
  comfortWattDelta?: number
}

/** Shape persisted in Telegram CloudStorage. */
export interface UserStorageSchema {
  version: number
  riderWeightKg: number
  preferredUnit: PressureUnit
  /** Optional: profiles stored before this field existed fall back to `'mm'`. */
  preferredTireWidthUnit?: TireWidthUnit
  savedBikes: BikeProfile[]
  lastSelectedBikeId: string | null
}
