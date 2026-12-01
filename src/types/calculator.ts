/**
 * Shared domain types for the tire pressure calculator.
 *
 * Pure type module (see `.clinerules` §3): type declarations only — no runtime
 * code, no React, no DOM, no Telegram SDK.
 */

/** Kind of bike the setup is intended for. */
export type BikeType = 'road' | 'gravel' | 'mtb' | 'city'

/** Riding surface, the main driver of the pressure adjustment. */
export type SurfaceType = 'dry_asphalt' | 'wet_asphalt' | 'gravel' | 'roots'

/** How the tire is mounted on the rim. */
export type TubeType = 'tubes' | 'tubeless' | 'tubular'

/** Wheel diameter designation (ISO/ETRTO colloquial names). */
export type WheelDiameter = '700c' | '650b' | '32' | '29' | '27.5' | '26' | '24' | '20'

/** Unit used to display the calculated pressure. */
export type PressureUnit = 'bar' | 'psi'

/** Unit used to enter / display the tire width (stored value is always mm). */
export type TireWidthUnit = 'mm' | 'in'

/** Single wheel (tire + rim) description. */
export interface WheelSpec {
  diameter: WheelDiameter
  tireWidthMm: number
  tubeType: TubeType
  /** Inner rim width in mm — optional, refines the effective tire volume. */
  rimInnerWidthMm?: number
  /** Free-form casing description (e.g. `'tpi-120'`), reserved for tuning. */
  casingType?: string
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
}

/** Calculation-relevant subset of a preset (no identity, no ride context). */
export type BikeSetup = Pick<BikeProfile, 'bikeType' | 'bikeWeightKg' | 'frontWheel' | 'rearWheel'>

/** Everything needed to run the pressure calculation. */
export interface CalculationInput {
  riderWeightKg: number
  gearWeightKg: number
  /** Bike setup without identity fields — a calculation does not need them. */
  bike: BikeSetup
  surface: SurfaceType
  /** Ambient temperature in °C — optional, may affect future corrections. */
  temperatureC?: number
}

/** Calculated pressure for both wheels in both units. */
export interface PressureResult {
  front: { bar: number; psi: number }
  rear: { bar: number; psi: number }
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
