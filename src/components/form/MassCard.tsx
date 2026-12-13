import {
  MAX_BIKE_WEIGHT_KG,
  MAX_LUGGAGE_WEIGHT_KG,
  MAX_RIDER_WEIGHT_KG,
  MIN_BIKE_WEIGHT_KG,
  MIN_LUGGAGE_WEIGHT_KG,
  MIN_RIDER_WEIGHT_KG,
} from '@/core/defaults'
import { getTranslations, type Locale } from '@/core/i18n'
import CargoDistributionCards from './CargoDistributionCards'
import { CARD_CLASS, GROUP_TITLE_CLASS, NumberField } from './controls'
import type { BikeType, LuggageDistribution } from '@/types/calculator'

interface MassCardProps {
  riderWeightKg: number
  bikeWeightKg: number
  gearWeightKg: number
  luggageDistribution: LuggageDistribution
  /** Drives the frame/handlebar flavour of the cargo card icons. */
  bikeType: BikeType
  /** The cargo-position cards are a Pro control; Basic mode keeps the default. */
  isProMode: boolean
  /** Active UI language of every caption. */
  locale: Locale
  onRiderWeightChange: (kg: number) => void
  onBikeWeightChange: (kg: number) => void
  onGearWeightChange: (kg: number) => void
  onLuggageDistributionChange: (next: LuggageDistribution) => void
}

/** Rider + bike + gear in one module, headed by the total system mass. */
export default function MassCard({
  riderWeightKg,
  bikeWeightKg,
  gearWeightKg,
  luggageDistribution,
  bikeType,
  isProMode,
  locale,
  onRiderWeightChange,
  onBikeWeightChange,
  onGearWeightChange,
  onLuggageDistributionChange,
}: MassCardProps) {
  const t = getTranslations(locale)
  const totalKg = Math.round((riderWeightKg + bikeWeightKg + gearWeightKg) * 10) / 10

  return (
    <section aria-labelledby="mass-title" className={CARD_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={GROUP_TITLE_CLASS} id="mass-title">
          {t.massTitle}
        </h2>
        <span className="rounded-lg bg-app-accent px-2.5 py-1 text-sm font-bold text-app-accent-text tabular-nums">
          {totalKg} {t.kgUnit}
        </span>
      </div>
      <div className="flex flex-col gap-3">
        <NumberField
          id="rider-weight"
          label={t.riderLabel}
          layout="row"
          locale={locale}
          max={MAX_RIDER_WEIGHT_KG}
          min={MIN_RIDER_WEIGHT_KG}
          onChange={onRiderWeightChange}
          unit={t.kgUnit}
          value={riderWeightKg}
        />
        <NumberField
          id="bike-weight"
          label={t.bikeLabel}
          layout="row"
          locale={locale}
          max={MAX_BIKE_WEIGHT_KG}
          min={MIN_BIKE_WEIGHT_KG}
          onChange={onBikeWeightChange}
          unit={t.kgUnit}
          value={bikeWeightKg}
        />
        <NumberField
          id="gear-weight"
          label={t.gearLabel}
          layout="row"
          locale={locale}
          max={MAX_LUGGAGE_WEIGHT_KG}
          min={MIN_LUGGAGE_WEIGHT_KG}
          onChange={onGearWeightChange}
          unit={t.kgUnit}
          value={gearWeightKg}
        />
      </div>
      {/* The position of the load only matters in Pro mode, and only once there
          is luggage to place; Basic mode calculates with the discipline default. */}
      {isProMode && gearWeightKg > 0 && (
        <CargoDistributionCards
          bikeType={bikeType}
          locale={locale}
          onChange={onLuggageDistributionChange}
          value={luggageDistribution}
        />
      )}
    </section>
  )
}
