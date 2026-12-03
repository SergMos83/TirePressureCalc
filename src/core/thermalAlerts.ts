import {
  barToPsi,
  effectiveMaximumPressureBar,
  pressureAfterTemperatureChange,
} from '@/core/calculator'
import { resolveProSettings } from '@/core/inputState'
import type { CalculationInput, PressureResult, PressureUnit } from '@/types/calculator'

/**
 * Bidirectional thermodynamic safety badges of the result card.
 *
 * Pure module (see `.clinerules` §3). Two directions are checked for both
 * wheels, using the engine's own gas-law helper and rim / casing ceiling:
 *
 * - **cold**: tires pumped to the target indoors lose pressure outside, and the
 *   "pump higher indoors" advice may be capped by the rim limit (hookless 5.0);
 * - **warm**: a tire set to the target in the cold (or topped up outside) gains
 *   pressure in the warmth — above the rim limit it must be bled.
 *
 * Basic mode has no temperature inputs, so it never produces badges.
 */

export type ThermalAlertTone = 'cold' | 'caution' | 'danger'

export interface ThermalAlert {
  readonly id: string
  readonly tone: ThermalAlertTone
  readonly text: string
}

/** Below this spread the shift is within gauge accuracy (~0.1 bar). */
const MIN_ALERT_TEMP_DIFF_C = 5

/** Advice within this margin of the ceiling counts as "capped by the rim". */
const CEILING_MARGIN_BAR = 0.05

export function buildThermalAlerts(
  input: CalculationInput,
  result: PressureResult,
  unit: PressureUnit,
): ThermalAlert[] {
  const settings = resolveProSettings(input)
  if (!settings.isProMode) {
    return []
  }

  const warmC = settings.inflationTempC
  const rideC = settings.ridingTempC
  if (Math.abs(warmC - rideC) < MIN_ALERT_TEMP_DIFF_C) {
    return []
  }

  const { bikeType, frontWheel, rearWheel } = input.bike
  const frontMax = effectiveMaximumPressureBar(bikeType, frontWheel)
  const rearMax = effectiveMaximumPressureBar(bikeType, rearWheel)
  const limitBar = Math.min(frontMax, rearMax)
  const alerts: ThermalAlert[] = []

  if (rideC < warmC) {
    const frontCold = pressureAfterTemperatureChange(result.front.bar, warmC, rideC)
    const rearCold = pressureAfterTemperatureChange(result.rear.bar, warmC, rideC)
    alerts.push({
      id: 'cold-drop',
      tone: 'cold',
      text:
        `Накачка в тепле (${formatC(warmC)}) → на морозе (${formatC(rideC)}) давление упадёт до ` +
        `${formatPair(frontCold, rearCold, unit)}`,
    })

    const frontCapped =
      result.frontInflationBar !== undefined &&
      result.frontInflationBar >= frontMax - CEILING_MARGIN_BAR
    const rearCapped =
      result.rearInflationBar !== undefined && result.rearInflationBar >= rearMax - CEILING_MARGIN_BAR
    if (frontCapped || rearCapped) {
      alerts.push({
        id: 'cold-capped',
        tone: 'caution',
        text:
          `Накачка в помещении упирается в лимит обода ${formatPressure(limitBar, unit)} — ` +
          'на улице давление будет ниже целевого',
      })
    }

    const frontWarm = pressureAfterTemperatureChange(result.front.bar, rideC, warmC)
    const rearWarm = pressureAfterTemperatureChange(result.rear.bar, rideC, warmC)
    if (frontWarm > frontMax || rearWarm > rearMax) {
      alerts.push({
        id: 'warm-room',
        tone: 'danger',
        text:
          `При заносе с холода в тепло (${formatC(warmC)}) давление вырастет до ` +
          `${formatPair(frontWarm, rearWarm, unit)} — выше лимита обода ` +
          `${formatPressure(limitBar, unit)}, стравите воздух`,
      })
    }
    return alerts
  }

  const frontHot = pressureAfterTemperatureChange(result.front.bar, warmC, rideC)
  const rearHot = pressureAfterTemperatureChange(result.rear.bar, warmC, rideC)
  const overLimit = frontHot > frontMax || rearHot > rearMax
  alerts.push({
    id: 'warm-ride',
    tone: overLimit ? 'danger' : 'caution',
    text:
      `Накачка в прохладе (${formatC(warmC)}) → на жаре (${formatC(rideC)}) давление вырастет до ` +
      `${formatPair(frontHot, rearHot, unit)}` +
      (overLimit
        ? ` — выше лимита обода ${formatPressure(limitBar, unit)}, стравите воздух`
        : ''),
  })
  return alerts
}

function formatPair(frontBar: number, rearBar: number, unit: PressureUnit): string {
  return frontBar === rearBar
    ? formatPressure(frontBar, unit)
    : `${formatPressure(frontBar, unit)} / ${formatPressure(rearBar, unit)}`
}

function formatPressure(bar: number, unit: PressureUnit): string {
  if (unit === 'psi') {
    return `${barToPsi(bar)} PSI`
  }
  return `${Math.abs(bar) < 1 ? bar.toFixed(2) : bar.toFixed(1)} BAR`
}

function formatC(temperatureC: number): string {
  return `${temperatureC > 0 ? '+' : ''}${temperatureC} °C`
}
