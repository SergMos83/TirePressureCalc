import { useEffect, useRef, useState, type ReactNode } from 'react'
import StarsSupportCard from '@/components/StarsSupportCard'
import { effectiveMaximumPressureBar } from '@/core/calculator'
import { resolveProSettings } from '@/core/inputState'
import { CALCULATION_SIGNATURE, formatCalculationSummary } from '@/core/shareSummary'
import { copyTextToClipboard, triggerHapticNotification } from '@/telegram/webApp'
import type { CalculationInput, PressureResult, PressureUnit } from '@/types/calculator'

/**
 * Result panel: front and rear pressure, the BAR ⇄ PSI toggle, the contextual
 * Pro-mode callouts (temperature compensation, the ride priority, ETRTO hookless
 * limit, per-width pressure ceiling), the effective inflated width of the two
 * wheels, the "Скопировать для чата" share button and
 * the `"Посчитано в @BikeTPCbot"` signature, followed by the Telegram Stars
 * support block (`@/components/StarsSupportCard`).
 *
 * Presentational only — no calculation, no persistence: every number and flag
 * comes from `@/core/calculator` through `result`, and the shared text from
 * `@/core/shareSummary`.
 */

interface ResultDisplayProps {
  result: PressureResult | null
  unit: PressureUnit
  /** Form input — used only to explain the numbers (goal, temperatures). */
  input: CalculationInput
  onToggleUnit: () => void
}

interface WheelPressureProps {
  title: string
  bar: number
  psi: number
  unit: PressureUnit
}

interface CalloutProps {
  tone: 'info' | 'warning'
  title: string
  children: ReactNode
}

const UNIT_LABELS: Record<PressureUnit, string> = {
  bar: 'BAR',
  psi: 'PSI',
}

const CALLOUT_BASE_CLASS = 'flex flex-col gap-1 rounded border p-3 text-sm'
const CALLOUT_TONE_CLASS: Record<CalloutProps['tone'], string> = {
  info: 'border-app-border bg-app-surface',
  warning: 'border-amber-500/60 bg-app-surface text-amber-500',
}

/** Temporary label of the share button after a tap. */
type CopyState = 'idle' | 'copied' | 'failed'

/** Copy feedback bound to the exact result it was produced for. */
interface CopyFeedback {
  status: CopyState
  result: PressureResult
}

/** How long "Скопировано ✓" stays on the button, in ms. */
const COPY_FEEDBACK_MS = 2000

const COPY_BUTTON_LABELS: Record<CopyState, string> = {
  idle: 'Скопировать для чата',
  copied: 'Скопировано ✓',
  failed: 'Не удалось скопировать',
}

const COPY_BUTTON_BASE_CLASS =
  'w-full rounded border px-3 py-2 text-center text-sm break-words active:opacity-80'

const COPY_BUTTON_TONE_CLASS: Record<CopyState, string> = {
  idle: 'border-app-border bg-app-surface text-app-text',
  copied: 'border-app-accent bg-app-surface text-app-accent',
  failed: 'border-amber-500/60 bg-app-surface text-amber-500',
}

export default function ResultDisplay({ result, unit, input, onToggleUnit }: ResultDisplayProps) {
  // Hooks must run on every render, i.e. before the "no result" early return.
  // The feedback remembers which result it belongs to, so a freshly calculated
  // one never inherits the "Скопировано" label (derived during render, no effect).
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null)
  const copyResetTimer = useRef<number | null>(null)

  // A dismissed result must not leave a timer behind that touches state later.
  useEffect(
    () => () => {
      if (copyResetTimer.current !== null) {
        window.clearTimeout(copyResetTimer.current)
      }
    },
    [],
  )

  if (result === null) {
    return null
  }

  const secondaryUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'
  const proSettings = resolveProSettings(input)
  const hooklessLimited = result.frontHooklessLimited === true || result.rearHooklessLimited === true
  const widthCeilingLimited = result.maxWidthCeilingApplied === true
  const showComfortNote = proSettings.isProMode && proSettings.ridePriority === 'comfort'
  const summary = formatCalculationSummary(input, result)
  const copyState: CopyState =
    copyFeedback !== null && copyFeedback.result === result ? copyFeedback.status : 'idle'

  const handleCopy = () => {
    void copyTextToClipboard(summary).then((copied) => {
      setCopyFeedback({ status: copied ? 'copied' : 'failed', result })
      triggerHapticNotification(copied ? 'success' : 'warning')

      if (copyResetTimer.current !== null) {
        window.clearTimeout(copyResetTimer.current)
      }
      copyResetTimer.current = window.setTimeout(() => {
        copyResetTimer.current = null
        setCopyFeedback(null)
      }, COPY_FEEDBACK_MS)
    })
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <WheelPressure bar={result.front.bar} psi={result.front.psi} title="Переднее колесо" unit={unit} />
        <WheelPressure bar={result.rear.bar} psi={result.rear.psi} title="Заднее колесо" unit={unit} />
      </div>
      {/* Pro mode: the effective (inflated) width the engine used, or the note
          that the entered width is a caliper measurement. */}
      {proSettings.isProMode &&
        result.effectiveFrontWidthMm !== undefined &&
        result.effectiveRearWidthMm !== undefined && (
          <p className="text-xs text-app-muted">
            {proSettings.estimateRimInflation
              ? `Факт. ширина на ободе: ${formatWidthMm(result.effectiveFrontWidthMm)} / ${formatWidthMm(result.effectiveRearWidthMm)} мм`
              : 'Используется фактический замер ширины — раздутие от обода не учитывается'}
          </p>
        )}
      <button
        className="rounded border border-app-border bg-app-surface p-2 text-sm text-app-text active:opacity-80"
        onClick={onToggleUnit}
        type="button"
      >
        Показать в {UNIT_LABELS[secondaryUnit]}
      </button>
      {hooklessLimited && (
        <Callout title="Сработало ограничение безопасности ETRTO" tone="warning">
          Для ободов Hookless максимальное давление ограничено 5.0 bar (72.5 psi).
        </Callout>
      )}
      {widthCeilingLimited && (
        <Callout title="Сработал предел давления для этой ширины покрышки" tone="warning">
          {buildWidthCeilingHint(result, input)}
        </Callout>
      )}
      {result.hasSignificantTempDiff === true && (
        <Callout title="Поправка на температуру" tone="info">
          {buildTemperatureHint(result, unit, proSettings.inflationTempC, proSettings.ridingTempC)}
        </Callout>
      )}
      {showComfortNote && (
        <p className="text-xs text-app-muted">
          Режим комфорта: давление снижено на 7 % для лучшего зацепа и гашения вибраций
          (ориентировочно +{result.comfortWattDelta ?? 0} Вт к сопротивлению качению).
        </p>
      )}
      <button
        className={`${COPY_BUTTON_BASE_CLASS} ${COPY_BUTTON_TONE_CLASS[copyState]}`}
        onClick={handleCopy}
        type="button"
      >
        <span aria-live="polite">{COPY_BUTTON_LABELS[copyState]}</span>
      </button>
      <p className="text-center text-xs text-app-muted">{CALCULATION_SIGNATURE}</p>
      <StarsSupportCard />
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

function Callout({ tone, title, children }: CalloutProps) {
  return (
    <div className={`${CALLOUT_BASE_CLASS} ${CALLOUT_TONE_CLASS[tone]}`}>
      <p className="font-medium">{title}</p>
      <p className={tone === 'info' ? 'text-app-muted' : undefined}>{children}</p>
    </div>
  )
}

/**
 * "Pump it to X indoors" advice: the indoor gauge pressure that ends up on the
 * riding target once the tire cools/warms to the outside temperature.
 */
function buildTemperatureHint(
  result: PressureResult,
  unit: PressureUnit,
  inflationTempC: number,
  ridingTempC: number,
): string {
  const front = formatInflation(result.frontInflationBar, result.frontInflationPsi, unit)
  const rear = formatInflation(result.rearInflationBar, result.rearInflationPsi, unit)
  const pressureText =
    front === null || rear === null
      ? ''
      : `: перед ${front} · зад ${rear}`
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
function buildWidthCeilingHint(result: PressureResult, input: CalculationInput): string {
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

function formatInflation(
  bar: number | undefined,
  psi: number | undefined,
  unit: PressureUnit,
): string | null {
  if (bar === undefined || psi === undefined) {
    return null
  }
  return `${formatPressure(bar, psi, unit)} ${UNIT_LABELS[unit]}`
}

/** `+20` / `-10`: the sign makes a temperature change read at a glance. */
function formatTemperatureC(temperatureC: number): string {
  return `${temperatureC > 0 ? '+' : ''}${temperatureC}`
}

/**
 * bar keeps 1 decimal above 1 bar (2 for floatation pressures, matching
 * `@/core/calculator`), psi is an integer.
 */
function formatPressure(bar: number, psi: number, unit: PressureUnit): string {
  if (unit === 'psi') {
    return String(Math.round(psi))
  }
  return Math.abs(bar) < 1 ? bar.toFixed(2) : bar.toFixed(1)
}

/** Effective widths are reported to `0.1` mm (`@/core/calculator` rounds there). */
function formatWidthMm(widthMm: number): string {
  return widthMm.toFixed(1)
}
