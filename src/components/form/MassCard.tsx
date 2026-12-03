import {
  LUGGAGE_DISTRIBUTION_OPTIONS,
  MAX_BIKE_WEIGHT_KG,
  MAX_LUGGAGE_WEIGHT_KG,
  MAX_RIDER_WEIGHT_KG,
  MIN_BIKE_WEIGHT_KG,
  MIN_LUGGAGE_WEIGHT_KG,
  MIN_RIDER_WEIGHT_KG,
} from '@/core/defaults'
import { CARD_CLASS, GROUP_TITLE_CLASS, NumberField, SelectField } from './controls'
import type { LuggageDistribution } from '@/types/calculator'

interface MassCardProps {
  riderWeightKg: number
  bikeWeightKg: number
  gearWeightKg: number
  luggageDistribution: LuggageDistribution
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
  onRiderWeightChange,
  onBikeWeightChange,
  onGearWeightChange,
  onLuggageDistributionChange,
}: MassCardProps) {
  const totalKg = Math.round((riderWeightKg + bikeWeightKg + gearWeightKg) * 10) / 10

  return (
    <section aria-labelledby="mass-title" className={CARD_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={GROUP_TITLE_CLASS} id="mass-title">
          Масса системы
        </h2>
        <span className="rounded-lg bg-app-accent px-2.5 py-1 text-sm font-bold text-app-accent-text tabular-nums">
          {totalKg} кг
        </span>
      </div>
      <div className="flex flex-col gap-3">
        <NumberField
          id="rider-weight"
          label="Райдер"
          layout="row"
          max={MAX_RIDER_WEIGHT_KG}
          min={MIN_RIDER_WEIGHT_KG}
          onChange={onRiderWeightChange}
          unit="кг"
          value={riderWeightKg}
        />
        <NumberField
          id="bike-weight"
          label="Велосипед"
          layout="row"
          max={MAX_BIKE_WEIGHT_KG}
          min={MIN_BIKE_WEIGHT_KG}
          onChange={onBikeWeightChange}
          unit="кг"
          value={bikeWeightKg}
        />
        <NumberField
          id="gear-weight"
          label="Снаряжение"
          layout="row"
          max={MAX_LUGGAGE_WEIGHT_KG}
          min={MIN_LUGGAGE_WEIGHT_KG}
          onChange={onGearWeightChange}
          unit="кг"
          value={gearWeightKg}
        />
      </div>
      {/* The position of the load only matters once there is luggage to place. */}
      {gearWeightKg > 0 && (
        <SelectField
          id="luggage-distribution"
          label="Распределение груза"
          onChange={onLuggageDistributionChange}
          options={LUGGAGE_DISTRIBUTION_OPTIONS}
          value={luggageDistribution}
        />
      )}
    </section>
  )
}
