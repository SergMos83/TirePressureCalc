import type { PressureUnit } from '@/types/calculator'

/** Unit captions of the pressure readouts (`2.1 BAR`, `30 PSI`). */
export const PRESSURE_UNIT_LABELS: Record<PressureUnit, string> = {
  bar: 'BAR',
  psi: 'PSI',
}

/** 1 bar = 14.5038 psi — the same factor the physics engine converts with. */
const PSI_PER_BAR = 14.5038

/** BAR exactly as the card shows it: 2 decimals below 1 bar, otherwise 1 decimal. */
export function roundedBar(bar: number): number {
  const safe = Number.isFinite(bar) ? bar : 0
  return Math.abs(safe) < 1 ? Math.round(safe * 100) / 100 : Math.round(safe * 10) / 10
}

/**
 * PSI derived from the *rounded* BAR value, so every readout is consistent:
 * `3.1 bar` always shows `45 psi`, never the 45.7 psi of the raw target.
 */
export function psiFromRoundedBar(bar: number): number {
  return Math.round(roundedBar(bar) * PSI_PER_BAR)
}

/** bar keeps 1 decimal above 1 bar (2 for floatation pressures), psi is an integer. */
export function formatPressure(bar: number, psi: number, unit: PressureUnit): string {
  if (unit === 'psi') {
    // `psi` is only the fallback for a non-finite bar (a corrupt stored result).
    return String(Number.isFinite(bar) ? psiFromRoundedBar(bar) : Math.round(psi))
  }
  const rounded = roundedBar(bar)
  return Math.abs(rounded) < 1 ? rounded.toFixed(2) : rounded.toFixed(1)
}
