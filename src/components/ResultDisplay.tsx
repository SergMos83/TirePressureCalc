import type { PressureResult, PressureUnit } from '@/types/calculator'

/**
 * Minimal result panel: front and rear pressure, with a BAR ⇄ PSI toggle.
 *
 * Presentational only — no calculation, no persistence.
 */

interface ResultDisplayProps {
  result: PressureResult | null
  unit: PressureUnit
  onToggleUnit: () => void
}

interface WheelPressureProps {
  title: string
  bar: number
  psi: number
  unit: PressureUnit
}

const UNIT_LABELS: Record<PressureUnit, string> = {
  bar: 'BAR',
  psi: 'PSI',
}

export default function ResultDisplay({ result, unit, onToggleUnit }: ResultDisplayProps) {
  if (result === null) {
    return null
  }

  const secondaryUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'

  return (
    <section className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <WheelPressure bar={result.front.bar} psi={result.front.psi} title="Переднее колесо" unit={unit} />
        <WheelPressure bar={result.rear.bar} psi={result.rear.psi} title="Заднее колесо" unit={unit} />
      </div>
      <button
        className="rounded border border-app-border bg-app-surface p-2 text-sm text-app-text active:opacity-80"
        onClick={onToggleUnit}
        type="button"
      >
        Показать в {UNIT_LABELS[secondaryUnit]}
      </button>
    </section>
  )
}

function WheelPressure({ title, bar, psi, unit }: WheelPressureProps) {
  const secondaryUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'

  return (
    <div className="rounded border border-app-border bg-app-surface p-3">
      <p className="text-sm text-app-muted">{title}</p>
      <p className="text-2xl font-bold">
        {formatPressure(bar, psi, unit)} {UNIT_LABELS[unit]}
      </p>
      <p className="text-sm text-app-muted">
        {formatPressure(bar, psi, secondaryUnit)} {UNIT_LABELS[secondaryUnit]}
      </p>
    </div>
  )
}

/** bar is shown with 1 decimal, psi as an integer (both pre-rounded by `core`). */
function formatPressure(bar: number, psi: number, unit: PressureUnit): string {
  return unit === 'bar' ? bar.toFixed(1) : String(Math.round(psi))
}
