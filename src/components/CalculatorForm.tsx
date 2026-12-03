import { useState, type ReactNode } from 'react'
import {
  CALCULATOR_MODE_OPTIONS,
  CASING_TYPE_OPTIONS,
  LUGGAGE_DISTRIBUTION_OPTIONS,
  MAX_BIKE_WEIGHT_KG,
  MAX_LUGGAGE_WEIGHT_KG,
  MAX_RIDER_WEIGHT_KG,
  MIN_BIKE_WEIGHT_KG,
  MIN_LUGGAGE_WEIGHT_KG,
  MIN_RIDER_WEIGHT_KG,
  MTB_SUSPENSION_OPTIONS,
  RIDE_PRIORITY_SHORT_OPTIONS,
  RIM_INNER_WIDTH_MAX_MM,
  RIM_INNER_WIDTH_MIN_MM,
  RIM_INNER_WIDTH_STEP_MM,
  RIM_MATERIAL_OPTIONS,
  RIM_TYPE_OPTIONS,
  SURFACE_TYPE_OPTIONS,
  TEMPERATURE_INPUT_MAX_C,
  TEMPERATURE_INPUT_MIN_C,
  TEMPERATURE_STEP_C,
  TIRE_WIDTH_UNIT_OPTIONS,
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
import {
  TIRE_WIDTH_STEP_INCHES,
  TIRE_WIDTH_STEP_MM,
  formatTireWidth,
  parseDecimalInput,
  parseTireWidthInput,
  sanitizeDecimalText,
  sanitizeSignedDecimalText,
  stepTireWidth,
} from '@/core/tireWidth'
import { triggerHapticImpact, triggerHapticSelection } from '@/telegram/webApp'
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
 * disciplines, while **Pro** adds the three-position ride priority toggle
 * (Комфорт / Баланс / Скорость), the ambient temperatures, the rim-inflation
 * toggle («Учитывать раздутие от обода», on by default), the MTB frame-type
 * toggle (`Хардтейл` / `Двухподвес`, shown for the four MTB disciplines only) and
 * an independent card
 * per wheel (width, setup, rim width, profile, material, casing) with all 17
 * disciplines grouped into `<optgroup>` categories. The mode is a presentation
 * flag only: leaving Pro resets the priority to `balance` (see
 * `applyModeSwitch`), and all math stays in `@/core/calculator`.
 *
 * The form is controlled: every edit is reported through `onChange` as a new
 * immutable `CalculationInput`. The only local state is the raw text of number
 * inputs, so partially typed values (e.g. `72.`) stay editable.
 *
 * Every numeric field is a `type="text"` + `inputMode="decimal"` input, so the
 * comma of Russian mobile keyboards is accepted: the text is sanitized by the
 * `@/core/tireWidth` helpers, which treat `,` and `.` as the same separator.
 * Tire width is always stored in millimetres; `tireWidthUnit` only changes how
 * it is displayed and stepped, so toggling the unit never rewrites the value.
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

interface NumberFieldProps {
  id: string
  label: string
  value: number
  min?: number
  max?: number
  /** Increment of the − / + buttons (defaults to 0.5). */
  step?: number
  /** Narrow variant for the two-column temperature block. */
  compact?: boolean
  /** Keeps a leading minus so negative temperatures can be typed. */
  allowNegative?: boolean
  onChange: (next: number) => void
}

interface TireWidthFieldProps {
  id: string
  label: string
  tireWidthMm: number
  unit: TireWidthUnit
  /** Hidden on the rear card: the unit is a single, app-wide preference. */
  showUnitToggle?: boolean
  onChange: (tireWidthMm: number) => void
  onUnitChange: (unit: TireWidthUnit) => void
}

interface SelectOption<TValue extends string> {
  value: TValue
  label: string
}

/** `<optgroup>` of a grouped select (Pro-mode discipline list). */
interface SelectGroup<TValue extends string> {
  readonly label: string
  readonly options: readonly SelectOption<TValue>[]
}

interface SelectFieldProps<TValue extends string> {
  id: string
  label: string
  value: TValue
  /** Flat list — used when `groups` is omitted. */
  options: readonly SelectOption<TValue>[]
  /** Grouped list (rendered as `<optgroup>`s); wins over `options` when set. */
  groups?: readonly SelectGroup<TValue>[]
  onChange: (next: TValue) => void
}

interface SegmentedFieldProps<TValue extends string> {
  ariaLabel: string
  value: TValue
  options: readonly SelectOption<TValue>[]
  onChange: (next: TValue) => void
}

interface WheelCardProps {
  position: WheelPosition
  title: string
  wheel: WheelSpec
  tireWidthUnit: TireWidthUnit
  onTireWidthUnitChange: (unit: TireWidthUnit) => void
  onWheelChange: (patch: Partial<WheelSpec>) => void
  showUnitToggle?: boolean
  onCopyFromFront?: () => void
}

/** Step applied by the − / + buttons of every numeric field except width/rim/temp. */
const STEPPER_STEP = 0.5

const FIELD_CLASS = 'flex flex-col gap-1'
const COMPACT_FIELD_CLASS = 'flex min-w-0 flex-col gap-1'
const LABEL_CLASS = 'text-sm text-app-muted'
const STEPPER_LABEL_CLASS = 'text-center text-sm text-app-muted'
const COMPACT_STEPPER_LABEL_CLASS = 'text-center text-xs leading-tight text-app-muted'
const CONTROL_CLASS = 'w-full rounded border border-app-border bg-app-surface p-2 text-app-text'
const STEPPER_BUTTON_CLASS =
  'h-10 w-10 shrink-0 rounded border border-app-border bg-app-surface text-lg leading-none text-app-text active:opacity-70'
const STEPPER_INPUT_CLASS =
  'h-10 w-20 min-w-0 rounded border border-app-border bg-app-surface text-center font-medium text-app-text'
const COMPACT_STEPPER_BUTTON_CLASS =
  'h-9 w-8 shrink-0 rounded border border-app-border bg-app-surface text-base leading-none text-app-text active:opacity-70'
const COMPACT_STEPPER_INPUT_CLASS =
  'h-9 min-w-0 flex-1 rounded border border-app-border bg-app-surface text-center text-sm font-medium text-app-text'
const GROUP_TITLE_CLASS = 'text-xs font-semibold tracking-wide text-app-muted uppercase'
const SECTION_CLASS = 'flex flex-col gap-3 rounded-lg border border-app-border p-3'
const CARD_CLASS = 'flex flex-col gap-3 rounded border border-app-border p-3'
const SEGMENT_BUTTON_BASE_CLASS = 'flex-1 px-2 py-2 text-sm'
const SEGMENT_ACTIVE_CLASS = `${SEGMENT_BUTTON_BASE_CLASS} bg-app-accent font-medium text-app-accent-text`
const SEGMENT_INACTIVE_CLASS = `${SEGMENT_BUTTON_BASE_CLASS} bg-app-surface text-app-muted active:opacity-70`
const UNIT_TOGGLE_CLASS = 'flex shrink-0 overflow-hidden rounded border border-app-border'
const UNIT_TOGGLE_BUTTON_BASE_CLASS = 'px-2 py-0.5 text-xs'
const UNIT_TOGGLE_ACTIVE_CLASS = `${UNIT_TOGGLE_BUTTON_BASE_CLASS} bg-app-accent text-app-accent-text`
const UNIT_TOGGLE_INACTIVE_CLASS = `${UNIT_TOGGLE_BUTTON_BASE_CLASS} bg-app-surface text-app-muted active:opacity-70`
const COPY_BUTTON_CLASS =
  'shrink-0 rounded border border-app-border px-2 py-1 text-xs text-app-muted active:opacity-70'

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

  /** MTB frame type: a hardtail takes the rigid-rear adjustment, a full-suspension one not. */
  const handleMtbSuspensionChange = (nextSuspension: MtbSuspension) => {
    if (nextSuspension === mtbSuspension) {
      return
    }
    triggerHapticSelection()
    onChange({ ...value, mtbSuspension: nextSuspension })
  }

  /**
   * Rim-inflation toggle: on (`true`, default) the rim widens / pinches the
   * casing, off means the entered width is the caliper-measured width and the
   * engine uses it directly (`W_eff = W_nom`).
   */
  const handleEstimateRimInflationChange = (estimateRimInflation: boolean) => {
    if (estimateRimInflation === proSettings.estimateRimInflation) {
      return
    }
    triggerHapticSelection()
    onChange({ ...value, estimateRimInflation })
  }

  /**
   * Wheel size change: both wheels follow (Basic mode edits one setup anyway),
   * and a folding bike also receives the casing that fits its new wheel size —
   * 16" takes ~35 mm, 20" the ~45 mm balloon.
   */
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

      <div className="flex flex-col gap-3">
        <p className={GROUP_TITLE_CLASS}>Вес и покрышка</p>
        <NumberField
          id="rider-weight"
          label="Вес райдера, кг"
          max={MAX_RIDER_WEIGHT_KG}
          min={MIN_RIDER_WEIGHT_KG}
          onChange={(riderWeightKg) => onChange({ ...value, riderWeightKg })}
          value={value.riderWeightKg}
        />
        <NumberField
          id="bike-weight"
          label="Вес велосипеда, кг"
          max={MAX_BIKE_WEIGHT_KG}
          min={MIN_BIKE_WEIGHT_KG}
          onChange={(bikeWeightKg) => updateBike({ bikeWeightKg })}
          value={value.bike.bikeWeightKg}
        />
        <NumberField
          id="gear-weight"
          label="Вес снаряжения, кг"
          max={MAX_LUGGAGE_WEIGHT_KG}
          min={MIN_LUGGAGE_WEIGHT_KG}
          onChange={(gearWeightKg) => onChange({ ...value, gearWeightKg })}
          value={value.gearWeightKg}
        />
        {/* The position of the load only matters once there is luggage to place. */}
        {value.gearWeightKg > 0 && (
          <SelectField
            id="luggage-distribution"
            label="Распределение груза"
            onChange={(next) => onChange({ ...value, luggageDistribution: next })}
            options={LUGGAGE_DISTRIBUTION_OPTIONS}
            value={luggageDistribution}
          />
        )}
        {!isProMode && (
          <TireWidthField
            id="tire-width"
            label="Ширина покрышки"
            onChange={(tireWidthMm) => updateBothWheels({ tireWidthMm })}
            onUnitChange={onTireWidthUnitChange}
            tireWidthMm={frontWheel.tireWidthMm}
            unit={tireWidthUnit}
          />
        )}
      </div>

      <div className="flex flex-col gap-3">
        <p className={GROUP_TITLE_CLASS}>Велосипед и условия</p>
        {/*
          Basic mode offers the five core categories (the active discipline is
          always kept, so a stored Pro preset is never replaced); Pro mode groups
          all 15 disciplines into <optgroup> categories.
        */}
        <SelectField
          groups={isProMode ? getBikeTypeGroups() : undefined}
          id="bike-type"
          label="Тип велосипеда"
          onChange={handleBikeTypeChange}
          options={getBikeTypeOptions(isProMode, bikeType)}
          value={bikeType}
        />
        {/* Only the four MTB disciplines have a rear shock to configure. */}
        {isProMode && mtbSuspension !== null && (
          <div className={FIELD_CLASS}>
            <p className={LABEL_CLASS}>Тип рамы МТБ</p>
            <SegmentedField
              ariaLabel="Тип рамы МТБ"
              onChange={handleMtbSuspensionChange}
              options={MTB_SUSPENSION_OPTIONS}
              value={mtbSuspension}
            />
            <p className="text-xs text-app-muted">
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
        {!isProMode && (
          <SelectField
            id="tube-type"
            label="Тип камеры"
            onChange={(tubeType) => updateBothWheels({ tubeType })}
            options={TUBE_TYPE_OPTIONS}
            value={frontWheel.tubeType}
          />
        )}
        <SelectField
          id="surface-type"
          label="Покрытие"
          onChange={(surface) => onChange({ ...value, surface })}
          options={SURFACE_TYPE_OPTIONS}
          value={value.surface}
        />
      </div>

      {isProMode && (
        <section className={SECTION_CLASS}>
          <p className={GROUP_TITLE_CLASS}>Pro-настройки</p>

          <div className={FIELD_CLASS}>
            <p className={LABEL_CLASS}>Приоритет катания</p>
            <SegmentedField
              ariaLabel="Приоритет катания"
              onChange={handleRidePriorityChange}
              options={RIDE_PRIORITY_SHORT_OPTIONS}
              value={proSettings.ridePriority}
            />
            <p className="text-xs text-app-muted">
              Комфорт −7% давления (мягче и цепче) · Баланс — базовый расчёт · Скорость +7% (жёстче и
              быстрее катит)
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <NumberField
              allowNegative
              compact
              id="inflation-temp"
              label="Темп. накачки, °C"
              max={TEMPERATURE_INPUT_MAX_C}
              min={TEMPERATURE_INPUT_MIN_C}
              onChange={(inflationTempC) => onChange({ ...value, inflationTempC })}
              step={TEMPERATURE_STEP_C}
              value={proSettings.inflationTempC}
            />
            <NumberField
              allowNegative
              compact
              id="riding-temp"
              label="Темп. на улице, °C"
              max={TEMPERATURE_INPUT_MAX_C}
              min={TEMPERATURE_INPUT_MIN_C}
              onChange={(ridingTempC) => onChange({ ...value, ridingTempC })}
              step={TEMPERATURE_STEP_C}
              value={proSettings.ridingTempC}
            />
          </div>

          {/* Global Pro flag: on = the rim balloons the casing, off = caliper width. */}
          <div className={FIELD_CLASS}>
            <label
              className="flex items-center gap-2 text-sm text-app-text"
              htmlFor="estimate-rim-inflation"
            >
              <input
                checked={proSettings.estimateRimInflation}
                className="size-4 shrink-0 accent-app-accent"
                id="estimate-rim-inflation"
                onChange={(event) => handleEstimateRimInflationChange(event.target.checked)}
                type="checkbox"
              />
              <span>Учитывать раздутие от обода</span>
            </label>
            <p className="text-xs text-app-muted">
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
        className="rounded bg-app-accent p-2 font-medium text-app-accent-text active:opacity-80"
        type="submit"
      >
        Рассчитать
      </button>
    </form>
  )
}

/** Raw text of a number input paired with the value it was parsed into. */
interface NumberDraft {
  readonly text: string
  readonly value: number
}

/**
 * Centered `[ − ] [ input ] [ + ]` stepper.
 *
 * `compact` shrinks it into a two-column grid (temperatures), `step` tunes the
 * increment (0.5 kg, 1 mm rim, 5 °C) and `allowNegative` keeps a leading minus
 * for winter temperatures.
 */
function NumberField({
  id,
  label,
  value,
  min,
  max,
  step = STEPPER_STEP,
  compact = false,
  allowNegative = false,
  onChange,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<NumberDraft>(() => ({ text: toDraft(value), value }))

  // Re-sync the text when the parent replaces the value (preset/reset). Partially
  // typed input such as `72.` is kept, because its parsed value still matches.
  const text = draft.value === value ? draft.text : toDraft(value)

  /** − / + buttons: fixed step, clamped to the bounds and rounded to 1 decimal. */
  const stepBy = (delta: number) => {
    const next = clampAndRound(value + delta, min, max)
    setDraft({ text: toDraft(next), value: next })
    onChange(next)
    if (next !== value) {
      // Light tap per successful step; silent no-op outside Telegram.
      triggerHapticImpact('light')
    }
  }

  const handleTextChange = (raw: string) => {
    const sanitized = allowNegative ? sanitizeSignedDecimalText(raw) : sanitizeDecimalText(raw)
    const parsedValue = parseNumberDraft(sanitized, value)
    setDraft({ text: sanitized, value: parsedValue })
    onChange(parsedValue)
  }

  return (
    <div className={compact ? COMPACT_FIELD_CLASS : FIELD_CLASS}>
      <label className={compact ? COMPACT_STEPPER_LABEL_CLASS : STEPPER_LABEL_CLASS} htmlFor={id}>
        {label}
      </label>
      <div
        className={
          compact ? 'flex items-center justify-center gap-1' : 'flex items-center justify-center gap-2'
        }
      >
        <button
          aria-label={`Уменьшить: ${label}`}
          className={compact ? COMPACT_STEPPER_BUTTON_CLASS : STEPPER_BUTTON_CLASS}
          onClick={() => stepBy(-step)}
          type="button"
        >
          −
        </button>
        <input
          className={compact ? COMPACT_STEPPER_INPUT_CLASS : STEPPER_INPUT_CLASS}
          id={id}
          inputMode="decimal"
          onChange={(event) => handleTextChange(event.target.value)}
          type="text"
          value={text}
        />
        <button
          aria-label={`Увеличить: ${label}`}
          className={compact ? COMPACT_STEPPER_BUTTON_CLASS : STEPPER_BUTTON_CLASS}
          onClick={() => stepBy(step)}
          type="button"
        >
          +
        </button>
      </div>
    </div>
  )
}

/** Raw text of the width input paired with the value and unit it was typed for. */
interface TireWidthDraft {
  readonly text: string
  readonly tireWidthMm: number
  readonly unit: TireWidthUnit
}

/**
 * Tire width input with a compact `мм | дюймы` toggle.
 *
 * The model value stays in millimetres: the unit only decides the displayed
 * text and the − / + step, so switching units is loss-free and never rewrites
 * `tireWidthMm`. Only an actual number change (stepper or typing) converts.
 */
function TireWidthField({
  id,
  label,
  tireWidthMm,
  unit,
  showUnitToggle = true,
  onChange,
  onUnitChange,
}: TireWidthFieldProps) {
  const [draft, setDraft] = useState<TireWidthDraft>(() => ({
    text: formatTireWidth(tireWidthMm, unit),
    tireWidthMm,
    unit,
  }))

  // Same guard as `NumberField`, extended with the unit: a replaced value
  // (preset/reset) or a unit switch reformats the text from the stored mm.
  const text =
    draft.tireWidthMm === tireWidthMm && draft.unit === unit
      ? draft.text
      : formatTireWidth(tireWidthMm, unit)

  /** − / + buttons: unit-aware step (1 mm / 0.05 in), stored back as mm. */
  const stepBy = (direction: 1 | -1) => {
    const step = unit === 'mm' ? TIRE_WIDTH_STEP_MM : TIRE_WIDTH_STEP_INCHES
    const next = stepTireWidth(tireWidthMm, unit, direction * step)
    setDraft({ text: formatTireWidth(next, unit), tireWidthMm: next, unit })
    if (next !== tireWidthMm) {
      onChange(next)
      // Light tap per successful step; silent no-op outside Telegram.
      triggerHapticImpact('light')
    }
  }

  const handleUnitChange = (nextUnit: TireWidthUnit) => {
    if (nextUnit === unit) {
      return
    }
    // Only the display changes here: `tireWidthMm` is deliberately untouched.
    triggerHapticImpact('light')
    onUnitChange(nextUnit)
  }

  return (
    <div className={FIELD_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <label className={LABEL_CLASS} htmlFor={id}>
          {label}
        </label>
        {showUnitToggle && (
          <div aria-label="Единица ширины покрышки" className={UNIT_TOGGLE_CLASS} role="group">
            {TIRE_WIDTH_UNIT_OPTIONS.map((option) => (
              <button
                aria-pressed={option.value === unit}
                className={
                  option.value === unit ? UNIT_TOGGLE_ACTIVE_CLASS : UNIT_TOGGLE_INACTIVE_CLASS
                }
                key={option.value}
                onClick={() => handleUnitChange(option.value)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center justify-center gap-2">
        <button
          aria-label={`Уменьшить: ${label}`}
          className={STEPPER_BUTTON_CLASS}
          onClick={() => stepBy(-1)}
          type="button"
        >
          −
        </button>
        <input
          className={STEPPER_INPUT_CLASS}
          id={id}
          inputMode="decimal"
          onChange={(event) => {
            const rawText = sanitizeDecimalText(event.target.value)
            const next = parseTireWidthInput(rawText, unit, tireWidthMm)
            setDraft({ text: rawText, tireWidthMm: next, unit })
            onChange(next)
          }}
          type="text"
          value={text}
        />
        <button
          aria-label={`Увеличить: ${label}`}
          className={STEPPER_BUTTON_CLASS}
          onClick={() => stepBy(1)}
          type="button"
        >
          +
        </button>
      </div>
    </div>
  )
}

/**
 * One wheel of the Pro section: width, setup, rim width / profile / material and
 * casing.
 *
 * The rear card gets a `Скопировать с переднего` shortcut, so a symmetric setup
 * (rim material included) stays one tap away while asymmetric pressure tuning
 * remains possible.
 */
function WheelCard({
  position,
  title,
  wheel,
  tireWidthUnit,
  onTireWidthUnitChange,
  onWheelChange,
  showUnitToggle = false,
  onCopyFromFront,
}: WheelCardProps) {
  return (
    <div className={CARD_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{title}</p>
        {onCopyFromFront !== undefined && (
          <button className={COPY_BUTTON_CLASS} onClick={onCopyFromFront} type="button">
            Скопировать с переднего
          </button>
        )}
      </div>
      <TireWidthField
        id={`${position}-tire-width`}
        label="Ширина покрышки"
        onChange={(tireWidthMm) => onWheelChange({ tireWidthMm })}
        onUnitChange={onTireWidthUnitChange}
        showUnitToggle={showUnitToggle}
        tireWidthMm={wheel.tireWidthMm}
        unit={tireWidthUnit}
      />
      <SelectField
        id={`${position}-tube-type`}
        label="Сетап"
        onChange={(tubeType) => onWheelChange({ tubeType })}
        options={TUBE_TYPE_OPTIONS}
        value={wheel.tubeType}
      />
      <NumberField
        id={`${position}-rim-width`}
        label="Внутр. ширина обода, мм"
        max={RIM_INNER_WIDTH_MAX_MM}
        min={RIM_INNER_WIDTH_MIN_MM}
        onChange={(rimInnerWidthMm) => onWheelChange({ rimInnerWidthMm })}
        step={RIM_INNER_WIDTH_STEP_MM}
        value={wheel.rimInnerWidthMm}
      />
      <SelectField
        id={`${position}-rim-type`}
        label="Тип обода"
        onChange={(rimType) => onWheelChange({ rimType })}
        options={RIM_TYPE_OPTIONS}
        value={wheel.rimType}
      />
      <SelectField
        id={`${position}-rim-material`}
        label="Материал обода"
        onChange={(rimMaterial) => onWheelChange({ rimMaterial })}
        options={RIM_MATERIAL_OPTIONS}
        value={wheel.rimMaterial}
      />
      <SelectField
        id={`${position}-casing-type`}
        label="Каркас (TPI)"
        onChange={(casingType) => onWheelChange({ casingType })}
        options={CASING_TYPE_OPTIONS}
        value={wheel.casingType}
      />
    </div>
  )
}

/**
 * Segmented single-choice control (mode switch, riding goal).
 *
 * Buttons are `flex-1`, so the control always fits the narrow Telegram viewport
 * without horizontal overflow, and tapping the active option is a no-op.
 */
function SegmentedField<TValue extends string>({
  ariaLabel,
  value,
  options,
  onChange,
}: SegmentedFieldProps<TValue>) {
  return (
    <div
      aria-label={ariaLabel}
      className="flex overflow-hidden rounded-lg border border-app-border"
      role="group"
    >
      {options.map((option) => (
        <button
          aria-pressed={option.value === value}
          className={option.value === value ? SEGMENT_ACTIVE_CLASS : SEGMENT_INACTIVE_CLASS}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function SelectField<TValue extends string>({
  id,
  label,
  value,
  options,
  groups,
  onChange,
}: SelectFieldProps<TValue>) {
  // Grouped and flat modes share one lookup for the picked value.
  const selectableOptions =
    groups === undefined ? options : groups.flatMap((group) => group.options)

  return (
    <div className={FIELD_CLASS}>
      <label className={LABEL_CLASS} htmlFor={id}>
        {label}
      </label>
      <select
        className={CONTROL_CLASS}
        id={id}
        onChange={(event) => {
          const next = selectableOptions.find((option) => option.value === event.target.value)
          if (next !== undefined) {
            onChange(next.value)
          }
        }}
        value={value}
      >
        {groups === undefined
          ? options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))
          : groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ))}
      </select>
    </div>
  )
}

function toDraft(value: number): string {
  return String(value)
}

/**
 * `''` means "cleared field" → 0; malformed input keeps the previous value.
 * Both `,` and `.` are accepted as the decimal separator.
 */
function parseNumberDraft(raw: string, fallback: number): number {
  if (raw.trim() === '') {
    return 0
  }
  return parseDecimalInput(raw) ?? fallback
}

/** Rounds to 1 decimal place (0.5 steps stay clean) and clamps to the bounds. */
function clampAndRound(value: number, min?: number, max?: number): number {
  const rounded = Math.round(value * 10) / 10
  if (min !== undefined && rounded < min) {
    return min
  }
  if (max !== undefined && rounded > max) {
    return max
  }
  return rounded
}

