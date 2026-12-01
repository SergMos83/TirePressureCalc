import type {
  BikeType,
  CalculationInput,
  PressureResult,
  SurfaceType,
  TubeType,
  WheelDiameter,
} from '@/types/calculator'

/**
 * Tire pressure calculation.
 *
 * Pure module (see `.clinerules` §3): deterministic functions only — no React,
 * no DOM, no Telegram SDK, so it can be unit-tested in isolation.
 *
 * The formula is a coefficient-based placeholder calibrated against real-world
 * road values; every constant lives next to the code that uses it so the model
 * can be tuned (or replaced by a per-tire table) without touching the UI.
 */

/** mmHg-free conversion factor: 1 bar = 14.5038 psi. */
const PSI_PER_BAR = 14.5038

/** Never go below this load, otherwise light riders get unusable pressures. */
const MIN_TOTAL_WEIGHT_KG = 30

/** Narrowest tire width considered by the formula (limits pressure spikes). */
const MIN_TIRE_WIDTH_MM = 18

/** Load coefficient: ~84 kg total on 28 mm tires yields ~5.46 bar base. */
const BASE_LOAD_COEFFICIENT = 1.82

/** Absolute safety window for a bicycle tire, in bar. */
const MIN_PRESSURE_BAR = 0.8
const MAX_PRESSURE_BAR = 9

/** Static axle load split: front carries less of the total weight than the rear. */
const FRONT_AXLE_FACTOR = 0.92
const REAR_AXLE_FACTOR = 1.06

/** Multiplier used when a value is missing at runtime (defensive lookup). */
const NEUTRAL_COEFFICIENT = 1

const TUBE_TYPE_COEFFICIENTS: Record<TubeType, number> = {
  tubes: 1,
  tubeless: 0.9,
  tubular: 1.05,
}

const SURFACE_COEFFICIENTS: Record<SurfaceType, number> = {
  dry_asphalt: 1,
  wet_asphalt: 0.95,
  gravel: 0.85,
  roots: 0.75,
}

const BIKE_TYPE_COEFFICIENTS: Record<BikeType, number> = {
  road: 1,
  gravel: 0.95,
  mtb: 0.9,
  city: 0.95,
}

const WHEEL_DIAMETER_COEFFICIENTS: Record<WheelDiameter, number> = {
  '700c': 1,
  '32': 0.94,
  '29': 0.98,
  '650b': 1.02,
  '27.5': 1.02,
  '26': 1.05,
  '24': 1.12,
  '20': 1.25,
}

/**
 * Converts a pressure in bar to psi, rounded to the nearest integer.
 * @example barToPsi(5.46) // 79
 */
export function barToPsi(bar: number): number {
  return Math.round(bar * PSI_PER_BAR)
}

/**
 * Calculates the recommended front and rear tire pressure for a bike setup.
 *
 * @param input Rider weight, bike setup, riding surface and optional extras.
 * @returns Pressure for both wheels in bar (1 decimal) and psi (integer).
 */
export function calculateTirePressure(input: CalculationInput): PressureResult {
  const totalWeightKg = computeTotalWeightKg(input)
  const { bike, surface } = input

  const frontRawBar = calculateWheelRawBar(
    bike.frontWheel.tireWidthMm,
    bike.frontWheel.tubeType,
    bike.frontWheel.diameter,
    bike.bikeType,
    surface,
    totalWeightKg,
    FRONT_AXLE_FACTOR,
  )

  const rearRawBar = calculateWheelRawBar(
    bike.rearWheel.tireWidthMm,
    bike.rearWheel.tubeType,
    bike.rearWheel.diameter,
    bike.bikeType,
    surface,
    totalWeightKg,
    REAR_AXLE_FACTOR,
  )

  return {
    front: toWheelPressure(frontRawBar),
    rear: toWheelPressure(rearRawBar),
  }
}

/** Sums rider, bike and gear weight, with a sane lower bound for the model. */
function computeTotalWeightKg(input: CalculationInput): number {
  const riderWeightKg = toFiniteNumber(input.riderWeightKg)
  const bikeWeightKg = toFiniteNumber(input.bike.bikeWeightKg)
  const gearWeightKg = Math.max(0, toFiniteNumber(input.gearWeightKg))
  return Math.max(MIN_TOTAL_WEIGHT_KG, riderWeightKg + bikeWeightKg + gearWeightKg)
}

/** Builds the clamped (but unrounded) pressure for one wheel. */
function calculateWheelRawBar(
  tireWidthMm: number,
  tubeType: TubeType,
  diameter: WheelDiameter,
  bikeType: BikeType,
  surface: SurfaceType,
  totalWeightKg: number,
  axleFactor: number,
): number {
  const effectiveWidthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(tireWidthMm))
  const baseBar = (totalWeightKg * BASE_LOAD_COEFFICIENT) / effectiveWidthMm

  const adjustedBar =
    baseBar *
    pickCoefficient(TUBE_TYPE_COEFFICIENTS, tubeType) *
    pickCoefficient(BIKE_TYPE_COEFFICIENTS, bikeType) *
    pickCoefficient(SURFACE_COEFFICIENTS, surface) *
    pickCoefficient(WHEEL_DIAMETER_COEFFICIENTS, diameter) *
    axleFactor

  return clampBar(adjustedBar)
}

/** Maps an unrounded bar value to the rounded bar/psi pair. */
function toWheelPressure(rawBar: number): { bar: number; psi: number } {
  return { bar: roundBar(rawBar), psi: barToPsi(rawBar) }
}

function clampBar(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_PRESSURE_BAR
  }
  return Math.min(MAX_PRESSURE_BAR, Math.max(MIN_PRESSURE_BAR, value))
}

function roundBar(value: number): number {
  return Math.round(value * 10) / 10
}

function toFiniteNumber(value: number): number {
  return Number.isFinite(value) ? value : 0
}

function pickCoefficient<TKey extends string>(
  coefficients: Record<TKey, number>,
  key: TKey,
): number {
  return coefficients[key] ?? NEUTRAL_COEFFICIENT
}
