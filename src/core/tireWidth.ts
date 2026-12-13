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

/**
 * Narrowest / widest tire width accepted in millimetres.
 *
 * The upper bound is deliberately 135 mm: modern adventure-gravel and
 * monster-cross tires (50–65 mm / 2.0"–2.5") must pass through untouched, and
 * the widest fat-bike casings (up to ~132 mm) still fit. Clamping at 45–50 mm
 * would silently shrink a gravel setup and skew its pressure.
 */
export const TIRE_WIDTH_MIN_MM = 18
export const TIRE_WIDTH_MAX_MM = 135

/**
 * The same window in inches (down to city tires, up to fat-bike 5.3").
 *
 * Both bounds are rounded inwards (0.71" = 18.0 mm, 5.31" = 134.9 mm), so an
 * inch input can never produce a stored millimetre width outside the mm window.
 */
export const TIRE_WIDTH_MIN_INCHES = 0.71
export const TIRE_WIDTH_MAX_INCHES = 5.31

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

/**
 * Nominal width with its unit, as shown on the result card: `40 мм` / `1.57"`.
 * Millimetre widths stay integral — the stored nominal width is integer mm.
 * `mmLabel` is the localized millimetre caption (`мм`, `mm`, `毫米`, …).
 */
export function formatTireWidthLabel(
  tireWidthMm: number,
  unit: TireWidthUnit,
  mmLabel = 'мм',
): string {
  return unit === 'mm'
    ? `${Math.round(sanitize(tireWidthMm))} ${mmLabel}`
    : `${tireWidthToInches(tireWidthMm).toFixed(2)}"`
}

/**
 * Measured (effective) width with its unit, as shown on the result card:
 * `42.5 мм` / `1.67"`. The sub-millimetre part matters here — the rim widens the
 * casing by a few tenths of a millimetre.
 */
export function formatMeasuredTireWidth(
  tireWidthMm: number,
  unit: TireWidthUnit,
  mmLabel = 'мм',
): string {
  return unit === 'mm'
    ? `${sanitize(tireWidthMm).toFixed(1)} ${mmLabel}`
    : `${tireWidthToInches(tireWidthMm).toFixed(2)}"`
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
 * Normalizes a decimal separator for parsing: trims the text and replaces the
 * comma inserted by Russian mobile keyboards with a dot (`2,25` → `2.25`).
 *
 * Shared by every numeric input (`src/core` is the only place that parses text).
 */
export function normalizeDecimalSeparator(raw: string): string {
  return raw.trim().replace(',', '.')
}

/**
 * Cleans text as it is typed into a decimal field.
 *
 * Digits and a single decimal separator are kept, everything else (letters,
 * spaces, signs, duplicated separators) is dropped, so a pasted or mistyped
 * value can never corrupt the form state. The separator itself is preserved as
 * typed (`,` or `.`) so the keyboard feels native, and a trailing separator
 * survives to keep half-typed values like `2,` editable.
 */
export function sanitizeDecimalText(raw: string): string {
  let text = ''
  let hasSeparator = false
  for (const char of raw) {
    if (char >= '0' && char <= '9') {
      text += char
      continue
    }
    if (!hasSeparator && (char === ',' || char === '.')) {
      text += char
      hasSeparator = true
    }
  }
  return text
}

/**
 * Same as `sanitizeDecimalText`, but keeps a single leading minus, so the
 * temperature fields can accept negative values (`-10`). The sign is only kept
 * at the very beginning of the text — anywhere else it is dropped, which keeps
 * a pasted `10-5` from becoming an invalid number.
 */
export function sanitizeSignedDecimalText(raw: string): string {
  const text = sanitizeDecimalText(raw)
  return raw.trim().startsWith('-') ? `-${text}` : text
}

/**
 * Parses a decimal number typed with either `,` or `.`.
 * Returns `null` for an empty or malformed field, so the caller decides whether
 * that means `0` (weights) or "keep the previous value" (tire width).
 */
export function parseDecimalInput(raw: string): number | null {
  const text = normalizeDecimalSeparator(raw)
  if (text === '') {
    return null
  }
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Parses manual input typed in `unit` into stored millimetres.
 *
 * Both `,` and `.` are accepted as the decimal separator. An empty or malformed
 * field keeps `fallbackTireWidthMm`, so half-typed values (`0.`) never corrupt
 * the model; valid numbers are clamped to the unit window.
 */
export function parseTireWidthInput(
  raw: string,
  unit: TireWidthUnit,
  fallbackTireWidthMm: number,
): number {
  const parsed = parseDecimalInput(raw)
  if (parsed === null) {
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
