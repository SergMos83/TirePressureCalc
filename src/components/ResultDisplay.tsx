import { useEffect, useRef, useState, type Ref } from 'react'
import StarsSupportCard from '@/components/StarsSupportCard'
<<<<<<< HEAD
=======
import { PRESSURE_UNIT_LABELS as UNIT_LABELS, formatPressure } from '@/components/result/pressureFormat'
import AxleSplitGauge from '@/components/result/AxleSplitGauge'
import StatusBadge from '@/components/result/StatusBadge'
import TireCrossSection from '@/components/result/TireCrossSection'
import { calculateAxleLoadSplit, effectiveMaximumPressureBar } from '@/core/calculator'
import { getTranslations, type Locale, type TranslationDict } from '@/core/i18n'
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
import { resolveProSettings } from '@/core/inputState'
import {
  PRESSURE_UNIT_LABELS as UNIT_LABELS,
  buildTemperatureHint,
  buildWidthCeilingHint,
  formatPressure,
  formatWidthMm,
} from '@/core/resultFormat'
import { formatCalculationSummary } from '@/core/shareSummary'
<<<<<<< HEAD
import { copyTextToClipboard, triggerHapticNotification } from '@/telegram/webApp'
import type { CalculationInput, PressureResult, PressureUnit } from '@/types/calculator'
import { trackPressureEvent } from '@/utils/telemetry'
=======
import { buildThermalAlerts } from '@/core/thermalAlerts'
import {
  copyTextToClipboard,
  triggerHapticImpact,
  triggerHapticNotification,
} from '@/telegram/webApp'
import type { CalculationInput, PressureResult, PressureUnit, TireWidthUnit } from '@/types/calculator'
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2

/**
 * Result panel: the hero gauge card (front / rear pressure, BAR ⇄ PSI toggle,
 * axle load split, tire cross-sections), the safety badges (thermal alerts,
 * ETRTO hookless limit, per-width ceiling, temperature advice, comfort note),
 * the "copy for chat" share button and the Stars support block.
 *
 * Presentational only — every number and flag comes from `@/core/*`, every
 * caption from the dictionary of the active locale.
 */

interface ResultDisplayProps {
  result: PressureResult | null
  unit: PressureUnit
  /** Unit of the tire widths (`мм` / `дюймы`) — the form toggle owns it. */
  tireWidthUnit: TireWidthUnit
  /** Form input — used only to explain the numbers (goal, temperatures). */
  input: CalculationInput
  /** Active UI language of every caption and of the share digest. */
  locale: Locale
  onToggleUnit: () => void
  /** The hero card itself, so the screen can watch it (sticky mini-bar). */
  cardRef?: Ref<HTMLDivElement>
}

const UNIT_ORDER: readonly PressureUnit[] = ['bar', 'psi']

<<<<<<< HEAD
interface CalloutProps {
  tone: 'info' | 'warning'
  title: string
  children: ReactNode
}

const CALLOUT_BASE_CLASS = 'flex flex-col gap-1 rounded border p-3 text-sm'
const CALLOUT_TONE_CLASS: Record<CalloutProps['tone'], string> = {
  info: 'border-app-border bg-app-surface',
  warning: 'border-amber-500/60 bg-app-surface text-amber-500',
}

/** Temporary label of the share button after a tap. */
=======
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
type CopyState = 'idle' | 'copied' | 'failed'

/** Copy feedback bound to the exact result it was produced for. */
interface CopyFeedback {
  status: CopyState
  result: PressureResult
}

const COPY_FEEDBACK_MS = 2000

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
  locale,
  onToggleUnit,
  cardRef,
}: ResultDisplayProps) {
  const t = getTranslations(locale)
  // Hooks run before the "no result" early return; the feedback remembers its
  // result, so a fresh calculation never inherits the "copied" label.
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
  const summary = formatCalculationSummary(input, result, tireWidthUnit, locale)
  const axleSplit = calculateAxleLoadSplit(input)
  const thermalAlerts = buildThermalAlerts(input, result, unit, locale)
  const copyState: CopyState =
    copyFeedback !== null && copyFeedback.result === result ? copyFeedback.status : 'idle'
  const copyLabels: Record<CopyState, string> = {
    idle: t.copyIdle,
    copied: t.copyCopied,
    failed: t.copyFailed,
  }

  const handleCopy = () => {
<<<<<<< HEAD
    // Funnel step 3: the tap itself is the signal, so it is reported at once.
    trackPressureEvent('copy_result', { bike_type: input.bike.bikeType, unit })
=======
    // The tap itself gets a light impact; the outcome is confirmed below.
    triggerHapticImpact('light')
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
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
            {t.recommendedPressure}
          </h2>
          <div
            aria-label={t.pressureUnitAriaLabel}
            className="flex gap-0.5 rounded-full border border-app-border bg-app-bg p-0.5"
            role="group"
          >
            {UNIT_ORDER.map((option) => (
              <button
                aria-pressed={option === unit}
                className={
                  option === unit
                    ? 'min-h-8 rounded-full bg-app-accent px-3 text-xs leading-tight font-bold text-app-accent-text'
                    : 'min-h-8 rounded-full px-3 text-xs leading-tight font-medium text-app-muted active:opacity-70'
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
          <PressureReadout
            bar={result.front.bar}
            psi={result.front.psi}
            title={t.frontLabel}
            unit={unit}
          />
          <PressureReadout
            bar={result.rear.bar}
            psi={result.rear.psi}
            title={t.rearLabel}
            unit={unit}
          />
        </div>

        <div className="h-px bg-app-border" />
        <AxleSplitGauge locale={locale} split={axleSplit} />

        {result.effectiveFrontWidthMm !== undefined && result.effectiveRearWidthMm !== undefined && (
          <TireCrossSection
            estimateRimInflation={proSettings.estimateRimInflation}
            front={{
              title: t.frontLabel,
              nominalMm: frontWheel.tireWidthMm,
              effectiveMm: result.effectiveFrontWidthMm,
              rimInnerMm: frontWheel.rimInnerWidthMm,
            }}
            locale={locale}
            rear={{
              title: t.rearLabel,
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
        <StatusBadge title={t.hooklessBadgeTitle} tone="caution">
          {t.hooklessBadgeText}
        </StatusBadge>
      )}
      {widthCeilingLimited && (
        <StatusBadge title={t.widthCeilingBadgeTitle} tone="caution">
          {buildWidthCeilingHint(t, result, input)}
        </StatusBadge>
      )}
      {result.hasSignificantTempDiff === true && (
        <StatusBadge title={t.temperatureBadgeTitle} tone="info">
          {buildTemperatureHint(
            t,
            result,
            unit,
            proSettings.inflationTempC,
            proSettings.ridingTempC,
          )}
        </StatusBadge>
      )}
      {showComfortNote && (
        <p className="text-xs leading-relaxed text-app-muted text-pretty">
          {t.comfortNote(result.comfortWattDelta ?? 0)}
        </p>
      )}
      <button
        className={`min-h-11 w-full rounded-xl border bg-app-surface px-3 text-sm leading-tight font-medium break-words active:opacity-80 ${COPY_BUTTON_TONE_CLASS[copyState]}`}
        onClick={handleCopy}
        type="button"
      >
        <span aria-live="polite">{copyLabels[copyState]}</span>
      </button>
      <StarsSupportCard locale={locale} />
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

<<<<<<< HEAD
function Callout({ tone, title, children }: CalloutProps) {
  return (
    <div className={`${CALLOUT_BASE_CLASS} ${CALLOUT_TONE_CLASS[tone]}`}>
      <p className="font-medium">{title}</p>
      <p className={tone === 'info' ? 'text-app-muted' : undefined}>{children}</p>
    </div>
  )
}
=======
/** Indoor gauge pressure that ends up on the riding target outside. */
function buildTemperatureHint(
  t: TranslationDict,
  result: PressureResult,
  unit: PressureUnit,
  inflationTempC: number,
  ridingTempC: number,
): string {
  const front = formatInflation(result.frontInflationBar, result.frontInflationPsi, unit)
  const rear = formatInflation(result.rearInflationBar, result.rearInflationPsi, unit)
  const pressures = front === null || rear === null ? '' : t.temperaturePressures(front, rear)

  return t.temperatureHint(
    formatTemperatureC(inflationTempC),
    formatTemperatureC(ridingTempC),
    pressures,
    ridingTempC > inflationTempC,
  )
}

/** The tightest capacity of the clamped wheels is the number the rider has to respect. */
function buildWidthCeilingHint(
  t: TranslationDict,
  result: PressureResult,
  input: CalculationInput,
): string {
  const ceilings: number[] = []
  if (result.frontMaxWidthCeilingApplied === true) {
    ceilings.push(effectiveMaximumPressureBar(input.bike.bikeType, input.bike.frontWheel))
  }
  if (result.rearMaxWidthCeilingApplied === true) {
    ceilings.push(effectiveMaximumPressureBar(input.bike.bikeType, input.bike.rearWheel))
  }

  if (ceilings.length === 0) {
    return t.widthCeilingNoLimit
  }

  return t.widthCeilingMax(Math.min(...ceilings).toFixed(1))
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
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
