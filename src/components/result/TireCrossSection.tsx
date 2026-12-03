import { getTranslations, type Locale } from '@/core/i18n'
import { formatMeasuredTireWidth, formatTireWidthLabel } from '@/core/tireWidth'
import type { TireWidthUnit } from '@/types/calculator'

interface WheelProfile {
  readonly title: string
  readonly nominalMm: number
  readonly effectiveMm: number
  readonly rimInnerMm: number
}

interface TireCrossSectionProps {
  front: WheelProfile
  rear: WheelProfile
  /** Active width unit of the form (`мм` / `дюймы`). */
  widthUnit: TireWidthUnit
  /** `false`: caliper mode — the effective width equals the entered width. */
  estimateRimInflation: boolean
  /** Active UI language of the captions and the aria labels. */
  locale: Locale
}

const VIEW_WIDTH = 120
const BEAD_Y = 96
const CENTER_X = VIEW_WIDTH / 2
/** Casing height relative to its width (a round-ish bicycle profile). */
const HEIGHT_RATIO = 0.9

/**
 * Side-by-side cross-sections of both wheels on one shared scale: the dashed
 * outline is the nominal width, the filled one the width on the rim.
 */
export default function TireCrossSection({
  front,
  rear,
  widthUnit,
  estimateRimInflation,
  locale,
}: TireCrossSectionProps) {
  const t = getTranslations(locale)
  const largestMm = Math.max(front.nominalMm, front.effectiveMm, rear.nominalMm, rear.effectiveMm)
  const scale = 96 / largestMm

  return (
    <figure className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <Section locale={locale} profile={front} scale={scale} widthUnit={widthUnit} />
        <Section locale={locale} profile={rear} scale={scale} widthUnit={widthUnit} />
      </div>
      <figcaption className="text-xs leading-relaxed text-app-muted text-pretty">
        {estimateRimInflation ? t.crossSectionEstimate : t.crossSectionMeasured}
      </figcaption>
    </figure>
  )
}

function Section({
  profile,
  scale,
  widthUnit,
  locale,
}: {
  profile: WheelProfile
  scale: number
  widthUnit: TireWidthUnit
  locale: Locale
}) {
  const t = getTranslations(locale)
  const rimHalf = (Math.min(profile.rimInnerMm, profile.effectiveMm * 0.9) * scale) / 2
  const nominal = casingPath(profile.nominalMm * scale, rimHalf)
  const effective = casingPath(profile.effectiveMm * scale, rimHalf)
  const nominalLabel = formatTireWidthLabel(profile.nominalMm, widthUnit, t.mmUnit)
  const effectiveLabel = formatMeasuredTireWidth(profile.effectiveMm, widthUnit, t.mmUnit)
  // In caliper mode both widths are the same number, so one value is enough.
  const showsTwoWidths = Math.abs(profile.effectiveMm - profile.nominalMm) >= 0.05

  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-app-bg p-2">
      <svg
        aria-label={t.crossSectionAria(profile.title, nominalLabel, effectiveLabel)}
        className="h-24 w-full text-app-accent"
        role="img"
        viewBox={`0 0 ${VIEW_WIDTH} 112`}
      >
        <path d={effective} fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2" />
        <path
          className="text-app-muted"
          d={nominal}
          fill="none"
          stroke="currentColor"
          strokeDasharray="3 3"
          strokeWidth="1.25"
        />
        <path
          className="text-app-text"
          d={`M ${CENTER_X - rimHalf - 3} ${BEAD_Y - 4} L ${CENTER_X - rimHalf - 3} 108 L ${CENTER_X + rimHalf + 3} 108 L ${CENTER_X + rimHalf + 3} ${BEAD_Y - 4} L ${CENTER_X + rimHalf} ${BEAD_Y - 4} L ${CENTER_X + rimHalf} 103 L ${CENTER_X - rimHalf} 103 L ${CENTER_X - rimHalf} ${BEAD_Y - 4} Z`}
          fill="currentColor"
        />
      </svg>
      <p className="text-xs text-app-muted">{profile.title}</p>
      <p className="text-sm font-semibold text-app-text tabular-nums">
        {nominalLabel}
        {showsTwoWidths && (
          <>
            {' → '}
            <span className="text-xs font-normal text-app-muted">{effectiveLabel}</span>
          </>
        )}
      </p>
    </div>
  )
}

/**
 * Upper part of an ellipse whose chord at the bead line equals the rim width:
 * the casing leaves the rim hooks and balloons out to its full width.
 */
function casingPath(widthPx: number, rimHalf: number): string {
  const rx = widthPx / 2
  const ry = (widthPx * HEIGHT_RATIO) / 2
  // The large clockwise arc between the two bead points runs over the top.
  return `M ${CENTER_X - rimHalf} ${BEAD_Y} A ${rx} ${ry} 0 1 1 ${CENTER_X + rimHalf} ${BEAD_Y} Z`
}
