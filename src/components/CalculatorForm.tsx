import type { ReactNode } from 'react'
import {
  CALCULATOR_MODE_OPTIONS,
  MTB_SUSPENSION_OPTIONS,
  RIDE_PRIORITY_SHORT_OPTIONS,
  SURFACE_TYPE_OPTIONS,
  TEMPERATURE_INPUT_MAX_C,
  TEMPERATURE_INPUT_MIN_C,
  TEMPERATURE_STEP_C,
  TUBE_TYPE_OPTIONS,
  WHEEL_DIAMETER_OPTIONS,
  getBikeTypeGroups,
  getBikeTypeOptions,
  getDefaultLuggageDistribution,
  normalizeLuggageDistribution,
  resolveMtbSuspension,
} from '@/core/defaults'
import {
  applyBikeType,
  applyModeSwitch,
  applyWheelDiameter,
  resolveProSettings,
  syncRearWheelToFront,
} from '@/core/inputState'
import { triggerHapticSelection } from '@/telegram/webApp'
import MassCard from './form/MassCard'
import WheelCard from './form/WheelCard'
import {
  CARD_CLASS,
  GROUP_TITLE_CLASS,
  HINT_CLASS,
  LABEL_CLASS,
  NumberField,
  PillField,
  SegmentedField,
  SelectField,
  TireWidthField,
} from './form/controls'
import type {
  BikeType,
  CalculationInput,
  CalculatorMode,
  MtbSuspension,
  RidePriority,
  TireWidthUnit,
  WheelDiameter,
  WheelPosition,
  WheelSpec,
} from '@/types/calculator'

/**
 * Input form for the pressure calculator.
 *
 * Two modes share one form: **Базовый** edits a single wheel setup (every tire
 * edit is mirrored into `frontWheel` and `rearWheel`) and offers the five core
 * disciplines, while **Pro** adds the ride priority toggle, the ambient
 * temperatures, the rim-inflation switch, the MTB frame-type toggle and an
 * independent card per wheel. The mode is a presentation flag only: all math
 * stays in `@/core/calculator`, all state transitions in `@/core/inputState`.
 *
 * The form is controlled: every edit is reported through `onChange` as a new
 * immutable `CalculationInput`.
 */

interface CalculatorFormProps {
  value: CalculationInput
  tireWidthUnit: TireWidthUnit
  onChange: (next: CalculationInput) => void
  onTireWidthUnitChange: (unit: TireWidthUnit) => void
  onSubmit: () => void
  /** Rendered right above the submit button — a fresh result pushes the button down. */
  children?: ReactNode
}

export default function CalculatorForm({
  value,
  tireWidthUnit,
  onChange,
  onTireWidthUnitChange,
  onSubmit,
  children,
}: CalculatorFormProps) {
  const isProMode = value.isProMode === true
  const proSettings = resolveProSettings(value)
  const { bikeType, frontWheel, rearWheel } = value.bike
  // Stored presets may predate the field, so the effective value is shown.
  const luggageDistribution =
    normalizeLuggageDistribution(value.luggageDistribution) ??
    getDefaultLuggageDistribution(bikeType)
  // `null` for every non-MTB discipline: only XC / trail / enduro / DH have a frame choice.
  const mtbSuspension = resolveMtbSuspension(bikeType, value.mtbSuspension)

  const updateBike = (patch: Partial<CalculationInput['bike']>) => {
    onChange({ ...value, bike: { ...value.bike, ...patch } })
  }

  /** Basic mode: one control set mirrored into both wheels. */
  const updateBothWheels = (patch: Partial<WheelSpec>) => {
    updateBike({
      frontWheel: { ...frontWheel, ...patch },
      rearWheel: { ...rearWheel, ...patch },
    })
  }

  /** Pro mode: only the wheel the control belongs to. */
  const updateWheel = (position: WheelPosition, patch: Partial<WheelSpec>) => {
    if (position === 'front') {
      updateBike({ frontWheel: { ...frontWheel, ...patch } })
      return
    }
    updateBike({ rearWheel: { ...rearWheel, ...patch } })
  }

  /** Mode switch: Basic re-aligns the wheels and drops the Pro overrides. */
  const handleModeChange = (mode: CalculatorMode) => {
    const nextProMode = mode === 'pro'
    if (nextProMode === isProMode) {
      return
    }
    triggerHapticSelection()
    onChange(applyModeSwitch(value, nextProMode))
  }

  /** A discipline change brings its own wheels (fat: 100 mm tire / 80 mm rim). */
  const handleBikeTypeChange = (nextBikeType: BikeType) => {
    if (nextBikeType === bikeType) {
      return
    }
    triggerHapticSelection()
    onChange(applyBikeType(value, nextBikeType))
  }

  const handleRidePriorityChange = (ridePriority: RidePriority) => {
    if (ridePriority === proSettings.ridePriority) {
      return
    }
    triggerHapticSelection()
    onChange({ ...value, ridePriority })
  }

  const handleMtbSuspensionChange = (nextSuspension: MtbSuspension) => {
    if (nextSuspension === mtbSuspension) {
      return
    }
    triggerHapticSelection()
    onChange({ ...value, mtbSuspension: nextSuspension })
  }

  /** On: the rim widens / pinches the casing. Off: the entered width is caliper-measured. */
  const handleEstimateRimInflationChange = (estimateRimInflation: boolean) => {
    triggerHapticSelection()
    onChange({ ...value, estimateRimInflation })
  }

  /** Both wheels follow; a folding bike also receives the casing of its new wheel size. */
  const handleWheelDiameterChange = (diameter: WheelDiameter) => {
    if (frontWheel.diameter === diameter && rearWheel.diameter === diameter) {
      return
    }
    triggerHapticSelection()
    onChange(applyWheelDiameter(value, diameter))
  }

  const handleCopyFrontToRear = () => {
    triggerHapticSelection()
    onChange(syncRearWheelToFront(value))
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <SegmentedField
        ariaLabel="Режим расчёта"
        onChange={handleModeChange}
        options={CALCULATOR_MODE_OPTIONS}
        value={isProMode ? 'pro' : 'basic'}
      />

      <MassCard
        bikeWeightKg={value.bike.bikeWeightKg}
        gearWeightKg={value.gearWeightKg}
        luggageDistribution={luggageDistribution}
        onBikeWeightChange={(bikeWeightKg) => updateBike({ bikeWeightKg })}
        onGearWeightChange={(gearWeightKg) => onChange({ ...value, gearWeightKg })}
        onLuggageDistributionChange={(next) => onChange({ ...value, luggageDistribution: next })}
        onRiderWeightChange={(riderWeightKg) => onChange({ ...value, riderWeightKg })}
        riderWeightKg={value.riderWeightKg}
      />

      {!isProMode && (
        <section aria-labelledby="tire-title" className={CARD_CLASS}>
          <h2 className={GROUP_TITLE_CLASS} id="tire-title">
            Покрышка
          </h2>
          <TireWidthField
            id="tire-width"
            label="Ширина покрышки"
            onChange={(tireWidthMm) => updateBothWheels({ tireWidthMm })}
            onUnitChange={onTireWidthUnitChange}
            tireWidthMm={frontWheel.tireWidthMm}
            unit={tireWidthUnit}
          />
          <PillField
            label="Тип камеры"
            onChange={(tubeType) => updateBothWheels({ tubeType })}
            options={TUBE_TYPE_OPTIONS}
            value={frontWheel.tubeType}
          />
        </section>
      )}

      <section aria-labelledby="bike-title" className={CARD_CLASS}>
        <h2 className={GROUP_TITLE_CLASS} id="bike-title">
          Велосипед и условия
        </h2>
        {/*
          Basic mode offers the five core categories (the active discipline is
          always kept, so a stored Pro preset is never replaced); Pro mode groups
          all disciplines into <optgroup> categories.
        */}
        <SelectField
          groups={isProMode ? getBikeTypeGroups() : undefined}
          id="bike-type"
          label="Тип велосипеда"
          onChange={handleBikeTypeChange}
          options={getBikeTypeOptions(isProMode, bikeType)}
          value={bikeType}
        />
        {isProMode && mtbSuspension !== null && (
          <div className="flex flex-col gap-1.5">
            <p className={LABEL_CLASS}>Тип рамы МТБ</p>
            <SegmentedField
              ariaLabel="Тип рамы МТБ"
              onChange={handleMtbSuspensionChange}
              options={MTB_SUSPENSION_OPTIONS}
              value={mtbSuspension}
            />
            <p className={HINT_CLASS}>
              Хардтейл — жёсткий задний треугольник и более передняя посадка · Двухподвес —
              амортизатор гасит удары
            </p>
          </div>
        )}
        <SelectField
          id="wheel-diameter"
          label="Диаметр колеса"
          onChange={handleWheelDiameterChange}
          options={WHEEL_DIAMETER_OPTIONS}
          value={frontWheel.diameter}
        />
        <SelectField
          id="surface-type"
          label="Покрытие"
          onChange={(surface) => onChange({ ...value, surface })}
          options={SURFACE_TYPE_OPTIONS}
          value={value.surface}
        />
      </section>

      {isProMode && (
        <section aria-labelledby="pro-title" className={CARD_CLASS}>
          <h2 className={GROUP_TITLE_CLASS} id="pro-title">
            Pro-настройки
          </h2>

          <div className="flex flex-col gap-1.5">
            <p className={LABEL_CLASS}>Приоритет катания</p>
            <SegmentedField
              ariaLabel="Приоритет катания"
              onChange={handleRidePriorityChange}
              options={RIDE_PRIORITY_SHORT_OPTIONS}
              value={proSettings.ridePriority}
            />
            <p className={HINT_CLASS}>
              Комфорт −7% давления (мягче и цепче) · Баланс — базовый расчёт · Скорость +7% (жёстче
              и быстрее катит)
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              allowNegative
              id="inflation-temp"
              label="Накачка"
              max={TEMPERATURE_INPUT_MAX_C}
              min={TEMPERATURE_INPUT_MIN_C}
              onChange={(inflationTempC) => onChange({ ...value, inflationTempC })}
              step={TEMPERATURE_STEP_C}
              unit="°C"
              value={proSettings.inflationTempC}
            />
            <NumberField
              allowNegative
              id="riding-temp"
              label="На улице"
              max={TEMPERATURE_INPUT_MAX_C}
              min={TEMPERATURE_INPUT_MIN_C}
              onChange={(ridingTempC) => onChange({ ...value, ridingTempC })}
              step={TEMPERATURE_STEP_C}
              unit="°C"
              value={proSettings.ridingTempC}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              aria-checked={proSettings.estimateRimInflation}
              className="flex min-h-11 items-center justify-between gap-3 text-left text-sm text-app-text"
              onClick={() => handleEstimateRimInflationChange(!proSettings.estimateRimInflation)}
              role="switch"
              type="button"
            >
              <span>Учитывать раздутие от обода</span>
              <span
                aria-hidden="true"
                className={
                  proSettings.estimateRimInflation
                    ? 'flex h-7 w-12 shrink-0 items-center justify-end rounded-full bg-app-accent p-0.5'
                    : 'flex h-7 w-12 shrink-0 items-center justify-start rounded-full border border-app-border bg-app-bg p-0.5'
                }
              >
                <span className="size-6 rounded-full bg-app-surface shadow" />
              </span>
            </button>
            <p className={HINT_CLASS}>
              {proSettings.estimateRimInflation
                ? 'Ширина на ободе = номинал + поправка на внутр. ширину обода'
                : 'Используется фактический замер ширины — поправка на обод отключена'}
            </p>
          </div>

          <WheelCard
            onTireWidthUnitChange={onTireWidthUnitChange}
            onWheelChange={(patch) => updateWheel('front', patch)}
            position="front"
            showUnitToggle
            tireWidthUnit={tireWidthUnit}
            title="Переднее колесо"
            wheel={frontWheel}
          />
          <WheelCard
            onCopyFromFront={handleCopyFrontToRear}
            onTireWidthUnitChange={onTireWidthUnitChange}
            onWheelChange={(patch) => updateWheel('rear', patch)}
            position="rear"
            tireWidthUnit={tireWidthUnit}
            title="Заднее колесо"
            wheel={rearWheel}
          />
        </section>
      )}

      {children}
      <button
        className="min-h-12 rounded-2xl bg-app-accent text-base font-semibold text-app-accent-text shadow-sm active:opacity-80"
        type="submit"
      >
        Рассчитать
      </button>
    </form>
  )
}
