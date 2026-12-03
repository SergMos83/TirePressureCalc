import type { PressureUnit } from '@/types/calculator'

/** Unit captions of the pressure readouts (`2.1 BAR`, `30 PSI`). */
export const PRESSURE_UNIT_LABELS: Record<PressureUnit, string> = {
  bar: 'BAR',
  psi: 'PSI',
}

/** bar keeps 1 decimal above 1 bar (2 for floatation pressures), psi is an integer. */
export function formatPressure(bar: number, psi: number, unit: PressureUnit): string {
  if (unit === 'psi') {
    return String(Math.round(psi))
  }
  return Math.abs(bar) < 1 ? bar.toFixed(2) : bar.toFixed(1)
}
