import { effectiveMaximumPressureBar } from '@/core/calculator'
import type { CalculationInput, PressureResult, PressureUnit } from '@/types/calculator'

/**
 * Text formatting of the result panel.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM — the hints and number
 * formats are deterministic, so the UI stays a thin renderer. Extracted from
 * `@/components/ResultDisplay` to keep the component small.
 */

/** Short unit captions used by every pressure string. */
export const PRESSURE_UNIT_LABELS: Record<PressureUnit, string> = {
  bar: 'BAR',
  psi: 'PSI',
}

/**
 * "Pump it to X indoors" advice: the indoor gauge pressure that ends up on the
 * riding target once the tire cools/warms to the outside temperature.
 */
export function buildTemperatureHint(
  result: PressureResult,
  unit: PressureUnit,
  inflationTempC: number,
  ridingTempC: number,
): string {
  const front = formatInflation(result.frontInflationBar, result.frontInflationPsi, unit)
  const rear = formatInflation(result.rearInflationBar, result.rearInflationPsi, unit)
  const pressureText = front === null || rear === null ? '' : `: перед ${front} · зад ${rear}`
  const verb = ridingTempC <= inflationTempC ? 'опустится' : 'поднимется'

  return (
    `Накачать в помещении (${formatTemperatureC(inflationTempC)} °C)${pressureText} ` +
    `(на улице при ${formatTemperatureC(ridingTempC)} °C давление ${verb} до целевого).`
  )
}

/**
 * Explains the casing clamp: the tightest capacity of the clamped wheels is the
 * number the rider has to respect (see `effectiveMaximumPressureBar`).
 */
export function buildWidthCeilingHint(result: PressureResult, input: CalculationInput): string {
  const ceilings: number[] = []
  if (result.frontMaxWidthCeilingApplied === true) {
    ceilings.push(effectiveMaximumPressureBar(input.bike.bikeType, input.bike.frontWheel))
  }
  if (result.rearMaxWidthCeilingApplied === true) {
    ceilings.push(effectiveMaximumPressureBar(input.bike.bikeType, input.bike.rearWheel))
  }

  if (ceilings.length === 0) {
    return 'Давление снижено до безопасного предела для этой ширины покрышки.'
  }

  return (
    `Для этой ширины покрышки максимум ${Math.min(...ceilings).toFixed(1)} bar` +
    ' — давление снижено до безопасного предела.'
  )
}

/**
 * bar keeps 1 decimal above 1 bar (2 for floatation pressures, matching
 * `@/core/calculator`), psi is an integer.
 */
export function formatPressure(bar: number, psi: number, unit: PressureUnit): string {
  if (unit === 'psi') {
    return String(Math.round(psi))
  }
  return Math.abs(bar) < 1 ? bar.toFixed(2) : bar.toFixed(1)
}

/** Effective widths are reported to `0.1` mm (`@/core/calculator` rounds there). */
export function formatWidthMm(widthMm: number): string {
  return widthMm.toFixed(1)
}

function formatInflation(
  bar: number | undefined,
  psi: number | undefined,
  unit: PressureUnit,
): string | null {
  if (bar === undefined || psi === undefined) {
    return null
  }
  return `${formatPressure(bar, psi, unit)} ${PRESSURE_UNIT_LABELS[unit]}`
}

/** `+20` / `-10`: the sign makes a temperature change read at a glance. */
function formatTemperatureC(temperatureC: number): string {
  return `${temperatureC > 0 ? '+' : ''}${temperatureC}`
}
