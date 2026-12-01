import type { TireWidthUnit } from '@/types/calculator'

/**
 * Tire width unit conversion, bounds and input parsing.
 *
 * Pure module (see `.clinerules` §3): the single source of truth for the
 * mm ⇄ inch conversion, so the UI never re-implements the formula.
 *
 * The stored width in `CalculationInput` is ALWAYS millimetres. The unit only
 * changes how that number is shown and how − / + steps are applied, which keeps
 * switching `мм` ⇄ `дюймы` completely loss-free.
 */

/** Exact definition: 1 in = 25.4 mm. */
export const MM_PER_INCH = 25.4

/** Narrowest / widest tire width accepted in millimetres. */
export const TIRE_WIDTH_MIN_MM = 18
export const TIRE_WIDTH_MAX_MM = 120

/** The same window in inches (down to city tires, up to fat-bike 4.75"). */
export const TIRE_WIDTH_MIN_INCHES = 0.7
export const TIRE_WIDTH_MAX_INCHES = 4.75

/** Stepper increments per unit. */
export const TIRE_WIDTH_STEP_MM = 1
export const TIRE_WIDTH_STEP_INCHES = 0.05

/** Converts a stored width to inches rounded to 2 decimals (display value). */
export function tireWidthToInches(tireWidthMm: number): number {
  return roundTo(sanitize(tireWidthMm) / MM_PER_INCH, 2)
}

/** Converts inches to the stored width: mm rounded to 1 decimal. */
export function inchesToTireWidthMm(inches: number): number {
  return roundTo(sanitize(inches) * MM_PER_INCH, 1)
}

/** Text shown in the tire width input: integer mm or inches with 2 decimals. */
export function formatTireWidth(tireWidthMm: number, unit: TireWidthUnit): string {
  return unit === 'mm'
    ? String(Math.round(sanitize(tireWidthMm)))
    : tireWidthToInches(tireWidthMm).toFixed(2)
}

/** Clamps a width to the mm window (integer millimetres). */
export function clampTireWidthMm(tireWidthMm: number): number {
  return clamp(Math.round(sanitize(tireWidthMm)), TIRE_WIDTH_MIN_MM, TIRE_WIDTH_MAX_MM)
}

/** Clamps a width to the inch window (2 decimals). */
export function clampTireWidthInches(inches: number): number {
  return clamp(roundTo(sanitize(inches), 2), TIRE_WIDTH_MIN_INCHES, TIRE_WIDTH_MAX_INCHES)
}

/**
 * Applies a − / + step expressed in the active unit and returns the new stored
 * width in millimetres. Stepping always starts from the displayed value, so the
 * input never accumulates rounding drift.
 */
export function stepTireWidth(
  tireWidthMm: number,
  unit: TireWidthUnit,
  delta: number,
): number {
  if (unit === 'mm') {
    return clampTireWidthMm(sanitize(tireWidthMm) + sanitize(delta))
  }
  const nextInches = clampTireWidthInches(tireWidthToInches(tireWidthMm) + sanitize(delta))
  return inchesToTireWidthMm(nextInches)
}

/**
 * Parses manual input typed in `unit` into stored millimetres.
 *
 * An empty or malformed field keeps `fallbackTireWidthMm`, so half-typed values
 * (`0.`) never corrupt the model; valid numbers are clamped to the unit window.
 */
export function parseTireWidthInput(
  raw: string,
  unit: TireWidthUnit,
  fallbackTireWidthMm: number,
): number {
  const text = raw.trim()
  if (text === '') {
    return fallbackTireWidthMm
  }
  const parsed = Number(text)
  if (!Number.isFinite(parsed)) {
    return fallbackTireWidthMm
  }
  return unit === 'mm' ? clampTireWidthMm(parsed) : inchesToTireWidthMm(clampTireWidthInches(parsed))
}

/** `true` for finite numbers only (defensive against empty numeric inputs). */
function sanitize(value: number): number {
  return Number.isFinite(value) ? value : 0
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
