import { PRESSURE_UNIT_LABELS, formatPressure } from '@/components/result/pressureFormat'
import { getTranslations, type Locale } from '@/core/i18n'
import type { PressureResult, PressureUnit } from '@/types/calculator'

interface StickyResultBarProps {
  result: PressureResult
  unit: PressureUnit
  /** Active UI language of the front / rear captions. */
  locale: Locale
  /** Brings the real result card back into view. */
  onTap: () => void
}

/**
 * Compact pressure summary pinned to the bottom edge of the screen (`sticky
 * bottom-0`). It only appears while the main result card is off-screen, so the
 * numbers stay one tap away after scrolling deep into the form.
 */
export default function StickyResultBar({ result, unit, locale, onTap }: StickyResultBarProps) {
  const t = getTranslations(locale)
  const unitLabel = PRESSURE_UNIT_LABELS[unit]

  return (
    <button
      className="sticky bottom-0 z-20 flex items-center justify-between gap-3 rounded-2xl border border-app-accent bg-app-surface px-4 py-2.5 text-sm leading-tight shadow-lg active:opacity-80"
      onClick={onTap}
      type="button"
    >
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 font-semibold text-app-text tabular-nums">
        <span>
          {t.frontLabel}: {formatPressure(result.front.bar, result.front.psi, unit)} {unitLabel}
        </span>
        <span aria-hidden="true" className="text-app-muted">
          •
        </span>
        <span>
          {t.rearLabel}: {formatPressure(result.rear.bar, result.rear.psi, unit)} {unitLabel}
        </span>
      </span>
      <svg
        aria-hidden="true"
        className="size-4 shrink-0 text-app-accent"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
      >
        <path d="M12 19V5" />
        <path d="m5 12 7-7 7 7" />
      </svg>
    </button>
  )
}
