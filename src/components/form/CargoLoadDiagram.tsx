import type { BikeType, LuggageDistribution } from '@/types/calculator'

/**
 * Handlebar flavour of the schematic.
 *
 * `'drop_bar'` is the road family curve, `'flat_bar'` the compact MTB / city
 * dot, and `'cargo'` the long cargo frame with a front and a rear basket.
 */
type BikeFrameStyle = 'drop_bar' | 'flat_bar' | 'cargo'

/** Which cargo block(s) of the schematic carry the luggage. */
type CargoZone = 'center' | 'front' | 'rear'

/**
 * Card icon of the cargo-position selector (Pro mode): a tiny side view of the
 * bike with the zone that the luggage occupies filled in accent color.
 *
 * Geometry is fixed (`viewBox="0 0 80 48"`), so all four cards line up: only the
 * frame flavour (drop bar / flat bar / cargo baskets) and the highlighted zone
 * change. The card label carries the meaning — the drawing is decorative.
 */

/** Road / gravel / cyclocross get the drop-bar curve, cargo gets baskets. */
function resolveBikeFrameStyle(bikeType: BikeType): BikeFrameStyle {
  if (bikeType === 'cargo') {
    return 'cargo'
  }
  if (bikeType === 'road' || bikeType === 'gravel' || bikeType === 'cyclocross') {
    return 'drop_bar'
  }
  return 'flat_bar'
}

/** Luggage zone(s) of every distribution — rear rack, frame bag, both racks. */
const CARGO_ZONES: Record<LuggageDistribution, readonly CargoZone[]> = {
  bikepacking: ['center'],
  rear_rack: ['rear'],
  full_touring: ['rear', 'front'],
  front_cargo: ['front'],
}

/** Telegram button color with the desktop fallback, as a Tailwind utility. */
const ACCENT_FILL_CLASS = 'fill-[var(--tg-theme-button-color,#2563eb)]'

interface CargoLoadDiagramProps {
  bikeType: BikeType
  distribution: LuggageDistribution
  /** Selected card: the schematic brightens to the primary text color. */
  isActive: boolean
}

export default function CargoLoadDiagram({
  bikeType,
  distribution,
  isActive,
}: CargoLoadDiagramProps) {
  const frameStyle = resolveBikeFrameStyle(bikeType)
  const isCargoBike = frameStyle === 'cargo'
  const rearHubX = isCargoBike ? 14 : 18
  const frontHubX = isCargoBike ? 66 : 62
  const wheelRadius = isCargoBike ? 8 : 9
  const zones = CARGO_ZONES[distribution]

  return (
    <svg
      aria-hidden="true"
      className={`h-12 w-20 shrink-0 ${isActive ? 'text-app-text' : 'text-app-muted'}`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
      viewBox="0 0 80 48"
    >
      <circle cx={rearHubX} cy="34" r={wheelRadius} />
      <circle cx={frontHubX} cy="34" r={wheelRadius} />
      <path d={`M${rearHubX} 34 L34 18 L36 34 L${rearHubX} 34`} />
      <path d="M34 18 L54 18 L36 34" />
      <path d={`M54 18 L${frontHubX} 34`} />
      {isCargoBike ? (
        <>
          {/* Long cargo base resting on both small wheels, plus basket outlines. */}
          <path d={`M${rearHubX} 26 L${frontHubX} 26`} />
          <rect height="8" rx="3" width="13" x="11" y="15" />
          <rect height="8" rx="3" width="10" x="58" y="13" />
          <path d="M54 18 L56 14" />
        </>
      ) : frameStyle === 'drop_bar' ? (
        <path d="M54 18 L56 14 C60 14 60 20 56 20" />
      ) : (
        <circle cx="55" cy="14" r="2.3" />
      )}
      {zones.includes('rear') && (
        <rect className={ACCENT_FILL_CLASS} height="8" rx="3" width="13" x="11" y="15" />
      )}
      {zones.includes('center') && (
        <rect className={ACCENT_FILL_CLASS} height="6.5" rx="2.5" width="14" x="37" y="19" />
      )}
      {zones.includes('front') && (
        <rect className={ACCENT_FILL_CLASS} height="8" rx="3" width="10" x="58" y="13" />
      )}
    </svg>
  )
}
