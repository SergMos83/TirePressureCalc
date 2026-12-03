interface WheelProfile {
  readonly title: string
  readonly nominalMm: number
  readonly effectiveMm: number
  readonly rimInnerMm: number
}

interface TireCrossSectionProps {
  front: WheelProfile
  rear: WheelProfile
  /** `false`: caliper mode — the effective width equals the entered width. */
  estimateRimInflation: boolean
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
  estimateRimInflation,
}: TireCrossSectionProps) {
  const largestMm = Math.max(front.nominalMm, front.effectiveMm, rear.nominalMm, rear.effectiveMm)
  const scale = 96 / largestMm

  return (
    <figure className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <Section profile={front} scale={scale} />
        <Section profile={rear} scale={scale} />
      </div>
      <figcaption className="text-xs leading-relaxed text-app-muted text-pretty">
        {estimateRimInflation
          ? 'Пунктир — номинал покрышки, заливка — фактическая ширина на ободе'
          : 'Используется фактический замер ширины — раздутие от обода не учитывается'}
      </figcaption>
    </figure>
  )
}

function Section({ profile, scale }: { profile: WheelProfile; scale: number }) {
  const rimHalf = (Math.min(profile.rimInnerMm, profile.effectiveMm * 0.9) * scale) / 2
  const nominal = casingPath(profile.nominalMm * scale, rimHalf)
  const effective = casingPath(profile.effectiveMm * scale, rimHalf)
  const delta = profile.effectiveMm - profile.nominalMm
  const deltaText = Math.abs(delta) < 0.05 ? '±0' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}`

  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-app-bg p-2">
      <svg
        aria-label={`${profile.title}: номинал ${profile.nominalMm} мм, на ободе ${profile.effectiveMm.toFixed(1)} мм`}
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
        {profile.effectiveMm.toFixed(1)} мм{' '}
        <span className="text-xs font-normal text-app-muted">({deltaText})</span>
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
