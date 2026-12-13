import { getTranslations, type Locale } from '@/core/i18n'
import type { AxleLoadSplit } from '@/core/calculator'

interface AxleSplitGaugeProps {
  split: AxleLoadSplit
  /** Active UI language of the captions and the aria label. */
  locale: Locale
}

const TRACK_X0 = 12
const TRACK_X1 = 288

/**
 * Front / rear load bar: two hubs at the ends and the center-of-mass marker at
 * the split point. Colors come from `currentColor`, so the gauge follows the
 * Telegram accent in both themes.
 */
export default function AxleSplitGauge({ split, locale }: AxleSplitGaugeProps) {
  const t = getTranslations(locale)
  const frontPercent = Math.round(split.frontShare * 100)
  const rearPercent = 100 - frontPercent
  const markerX = TRACK_X0 + (TRACK_X1 - TRACK_X0) * split.frontShare
  const ariaLabel = t.axleSplitAria(frontPercent, rearPercent)

  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="flex items-baseline justify-between text-xs text-app-muted">
        <span>
          <span className="text-sm font-semibold text-app-text tabular-nums">{frontPercent}%</span>{' '}
          {t.frontLabel.toLowerCase()} · {Math.round(split.frontKg)} {t.kgUnit}
        </span>
        <span>
          {Math.round(split.rearKg)} {t.kgUnit} · {t.rearLabel.toLowerCase()}{' '}
          <span className="text-sm font-semibold text-app-text tabular-nums">{rearPercent}%</span>
        </span>
      </figcaption>
      <svg
        aria-label={ariaLabel}
        className="h-8 w-full text-app-accent"
        role="img"
        viewBox="0 0 300 32"
      >
        <rect className="text-app-border" fill="currentColor" height="6" rx="3" width="276" x="12" y="13" />
        <rect fill="currentColor" height="6" rx="3" width={markerX - TRACK_X0} x={TRACK_X0} y="13" />
        <path d={`M ${markerX - 6} 4 L ${markerX + 6} 4 L ${markerX} 12 Z`} fill="currentColor" />
        <circle cx={TRACK_X0} cy="16" fill="currentColor" r="7" />
        <circle className="text-app-surface" cx={TRACK_X0} cy="16" fill="currentColor" r="3" />
        <circle cx={TRACK_X1} cy="16" fill="currentColor" r="7" />
        <circle className="text-app-surface" cx={TRACK_X1} cy="16" fill="currentColor" r="3" />
      </svg>
    </figure>
  )
}
