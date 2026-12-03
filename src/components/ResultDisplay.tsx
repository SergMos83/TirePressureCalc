import { useEffect, useRef, useState, type Ref } from 'react'
import StarsSupportCard from '@/components/StarsSupportCard'
import { PRESSURE_UNIT_LABELS as UNIT_LABELS, formatPressure } from '@/components/result/pressureFormat'
import AxleSplitGauge from '@/components/result/AxleSplitGauge'
import StatusBadge from '@/components/result/StatusBadge'
import TireCrossSection from '@/components/result/TireCrossSection'
import { calculateAxleLoadSplit, effectiveMaximumPressureBar } from '@/core/calculator'
import { resolveProSettings } from '@/core/inputState'
import { formatCalculationSummary } from '@/core/shareSummary'
import { buildThermalAlerts } from '@/core/thermalAlerts'
import {
  copyTextToClipboard,
  triggerHapticImpact,
  triggerHapticNotification,
} from '@/telegram/webApp'
import type { CalculationInput, PressureResult, PressureUnit, TireWidthUnit } from '@/types/calculator'

/**
 * Result panel: the hero gauge card (front / rear pressure, BAR ⇄ PSI toggle,
 * axle load split, tire cross-sections), the safety badges (thermal alerts,
 * ETRTO hookless limit, per-width ceiling, temperature advice, comfort note),
 * the "Скопировать для чата" share button and the Stars support block.
 *
 * Presentational only — every number and flag comes from `@/core/*`.
 */

interface ResultDisplayProps {
  result: PressureResult | null
  unit: PressureUnit
  /** Unit of the tire widths (`мм` / `дюймы`) — the form toggle owns it. */
  tireWidthUnit: TireWidthUnit
  /** Form input — used only to explain the numbers (goal, temperatures). */
  input: CalculationInput
  onToggleUnit: () => void
  /** The hero card itself, so the screen can watch it (sticky mini-bar). */
  cardRef?: Ref<HTMLDivElement>
}

const UNIT_ORDER: readonly PressureUnit[] = ['bar', 'psi']

type CopyState = 'idle' | 'copied' | 'failed'

/** Copy feedback bound to the exact result it was produced for. */
interface CopyFeedback {
  status: CopyState
  result: PressureResult
}

const COPY_FEEDBACK_MS = 2000

const COPY_BUTTON_LABELS: Record<CopyState, string> = {
  idle: 'Скопировать для чата',
  copied: 'Скопировано ✓',
  failed: 'Не удалось скопировать',
}

const COPY_BUTTON_TONE_CLASS: Record<CopyState, string> = {
  idle: 'border-app-border text-app-text',
  copied: 'border-app-accent text-app-accent',
  failed: 'border-app-danger/50 text-app-danger',
}

export default function ResultDisplay({
  result,
  unit,
  tireWidthUnit,
  input,
  onToggleUnit,
  cardRef,
}: ResultDisplayProps) {
  // Hooks run before the "no result" early return; the feedback remembers its
  // result, so a fresh calculation never inherits the "Скопировано" label.
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null)
  const copyResetTimer = useRef<number | null>(null)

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

  const proSettings = resolveProSettings(input)
  const hooklessLimited = result.frontHooklessLimited === true || result.rearHooklessLimited === true
  const widthCeilingLimited = result.maxWidthCeilingApplied === true
  const showComfortNote = proSettings.isProMode && proSettings.ridePriority === 'comfort'
  const summary = formatCalculationSummary(input, result, tireWidthUnit)
  const axleSplit = calculateAxleLoadSplit(input)
  const thermalAlerts = buildThermalAlerts(input, result, unit)
  const copyState: CopyState =
    copyFeedback !== null && copyFeedback.result === result ? copyFeedback.status : 'idle'

  const handleCopy = () => {
    // The tap itself gets a light impact; the outcome is confirmed below.
    triggerHapticImpact('light')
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

  const { frontWheel, rearWheel } = input.bike

  return (
    <section aria-labelledby="result-title" className="flex flex-col gap-3">
      <div
        className="flex flex-col gap-4 rounded-3xl border-2 border-app-accent bg-app-surface p-4 shadow-sm"
        ref={cardRef}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-app-muted uppercase" id="result-title">
            Рекомендуемое давление
          </h2>
          <div
            aria-label="Единица давления"
            className="flex gap-0.5 rounded-full border border-app-border bg-app-bg p-0.5"
            role="group"
          >
            {UNIT_ORDER.map((option) => (
              <button
                aria-pressed={option === unit}
                className={
                  option === unit
                    ? 'min-h-8 rounded-full bg-app-accent px-3 text-xs font-bold text-app-accent-text'
                    : 'min-h-8 rounded-full px-3 text-xs font-medium text-app-muted active:opacity-70'
                }
                key={option}
                onClick={option === unit ? undefined : onToggleUnit}
                type="button"
              >
                {UNIT_LABELS[option]}
              </button>
            ))}
          </div>
        </div>

        <div aria-live="polite" className="grid grid-cols-2 gap-3">
          <PressureReadout bar={result.front.bar} psi={result.front.psi} title="Перед" unit={unit} />
          <PressureReadout bar={result.rear.bar} psi={result.rear.psi} title="Зад" unit={unit} />
        </div>

        <div className="h-px bg-app-border" />
        <AxleSplitGauge split={axleSplit} />

        {result.effectiveFrontWidthMm !== undefined && result.effectiveRearWidthMm !== undefined && (
          <TireCrossSection
            estimateRimInflation={proSettings.estimateRimInflation}
            front={{
              title: 'Перед',
              nominalMm: frontWheel.tireWidthMm,
              effectiveMm: result.effectiveFrontWidthMm,
              rimInnerMm: frontWheel.rimInnerWidthMm,
            }}
            rear={{
              title: 'Зад',
              nominalMm: rearWheel.tireWidthMm,
              effectiveMm: result.effectiveRearWidthMm,
              rimInnerMm: rearWheel.rimInnerWidthMm,
            }}
            widthUnit={tireWidthUnit}
          />
        )}
      </div>

      {thermalAlerts.map((alert) => (
        <StatusBadge key={alert.id} tone={alert.tone}>
          {alert.text}
        </StatusBadge>
      ))}
      {hooklessLimited && (
        <StatusBadge title="Сработало ограничение безопасности ETRTO" tone="caution">
          Для ободов Hookless максимальное давление ограничено 5.0 bar (72.5 psi).
        </StatusBadge>
      )}
      {widthCeilingLimited && (
        <StatusBadge title="Сработал предел давления для этой ширины покрышки" tone="caution">
          {buildWidthCeilingHint(result, input)}
        </StatusBadge>
      )}
      {result.hasSignificantTempDiff === true && (
        <StatusBadge title="Поправка на температуру" tone="info">
          {buildTemperatureHint(result, unit, proSettings.inflationTempC, proSettings.ridingTempC)}
        </StatusBadge>
      )}
      {showComfortNote && (
        <p className="text-xs leading-relaxed text-app-muted text-pretty">
          Режим комфорта: давление снижено на 7 % для лучшего зацепа и гашения вибраций
          (ориентировочно +{result.comfortWattDelta ?? 0} Вт к сопротивлению качению).
        </p>
      )}
      <button
        className={`min-h-11 w-full rounded-xl border bg-app-surface px-3 text-sm font-medium break-words active:opacity-80 ${COPY_BUTTON_TONE_CLASS[copyState]}`}
        onClick={handleCopy}
        type="button"
      >
        <span aria-live="polite">{COPY_BUTTON_LABELS[copyState]}</span>
      </button>
      <StarsSupportCard />
    </section>
  )
}

interface PressureReadoutProps {
  title: string
  bar: number
  psi: number
  unit: PressureUnit
}

function PressureReadout({ title, bar, psi, unit }: PressureReadoutProps) {
  const secondaryUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'

  return (
    <div className="flex flex-col gap-0.5 rounded-2xl bg-app-bg p-3">
      <p className="text-xs font-semibold tracking-wider text-app-muted uppercase">{title}</p>
      <p className="flex items-baseline gap-1 text-app-text">
        <span className="text-5xl leading-none font-bold tracking-tight tabular-nums">
          {formatPressure(bar, psi, unit)}
        </span>
        <span className="text-sm font-semibold text-app-muted">{UNIT_LABELS[unit]}</span>
      </p>
      <p className="text-sm text-app-muted tabular-nums">
        {formatPressure(bar, psi, secondaryUnit)} {UNIT_LABELS[secondaryUnit]}
      </p>
    </div>
  )
}

/** Indoor gauge pressure that ends up on the riding target outside. */
function buildTemperatureHint(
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

/** The tightest capacity of the clamped wheels is the number the rider has to respect. */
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

function formatTemperatureC(temperatureC: number): string {
  return `${temperatureC > 0 ? '+' : ''}${temperatureC}`
}
