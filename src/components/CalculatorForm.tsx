import { useState, type ReactNode } from 'react'
import {
  BIKE_TYPE_OPTIONS,
  SURFACE_TYPE_OPTIONS,
  TIRE_WIDTH_UNIT_OPTIONS,
  TUBE_TYPE_OPTIONS,
  WHEEL_DIAMETER_OPTIONS,
} from '@/core/defaults'
import {
  TIRE_WIDTH_STEP_INCHES,
  TIRE_WIDTH_STEP_MM,
  formatTireWidth,
  parseDecimalInput,
  parseTireWidthInput,
  sanitizeDecimalText,
  stepTireWidth,
} from '@/core/tireWidth'
import { triggerHapticImpact } from '@/telegram/webApp'
import type { CalculationInput, TireWidthUnit, WheelSpec } from '@/types/calculator'

/**
 * Minimalist input form for the pressure calculator (Stage 1).
 *
 * The form is controlled: every edit is reported through `onChange` as a new
 * immutable `CalculationInput`. The only local state is the raw text of number
 * inputs, so partially typed values (e.g. `72.`) stay editable.
 *
 * Every numeric field is a `type="text"` + `inputMode="decimal"` input, so the
 * comma of Russian mobile keyboards is accepted: the text is sanitized by
 * `sanitizeDecimalText` and parsed by the `@/core/tireWidth` helpers, which
 * treat `,` and `.` as the same decimal separator.
 *
 * Tire width is always stored in millimetres; `tireWidthUnit` only changes how
 * it is displayed and stepped (`мм` / `дюймы`), so toggling the unit never
 * rewrites or rounds the stored value.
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
  onChange: (next: number) => void
}

interface SelectOption<TValue extends string> {
  value: TValue
  label: string
}

interface SelectFieldProps<TValue extends string> {
  id: string
  label: string
  value: TValue
  options: readonly SelectOption<TValue>[]
  onChange: (next: TValue) => void
}

/** Step applied by the − / + buttons of every numeric field except the width. */
const STEPPER_STEP = 0.5

const FIELD_CLASS = 'flex flex-col gap-1'
const LABEL_CLASS = 'text-sm text-app-muted'
const STEPPER_LABEL_CLASS = 'text-center text-sm text-app-muted'
const CONTROL_CLASS = 'w-full rounded border border-app-border bg-app-surface p-2 text-app-text'
const STEPPER_BUTTON_CLASS =
  'h-10 w-10 rounded border border-app-border bg-app-surface text-lg leading-none text-app-text active:opacity-70'
const STEPPER_INPUT_CLASS =
  'h-10 w-20 rounded border border-app-border bg-app-surface text-center font-medium text-app-text'
const GROUP_TITLE_CLASS = 'text-xs font-semibold tracking-wide text-app-muted uppercase'
const UNIT_TOGGLE_CLASS = 'flex overflow-hidden rounded border border-app-border'
const UNIT_TOGGLE_BUTTON_BASE_CLASS = 'px-2 py-0.5 text-xs'
const UNIT_TOGGLE_ACTIVE_CLASS = `${UNIT_TOGGLE_BUTTON_BASE_CLASS} bg-app-accent text-app-accent-text`
const UNIT_TOGGLE_INACTIVE_CLASS = `${UNIT_TOGGLE_BUTTON_BASE_CLASS} bg-app-surface text-app-muted active:opacity-70`

export default function CalculatorForm({
  value,
  tireWidthUnit,
  onChange,
  onTireWidthUnitChange,
  onSubmit,
  children,
}: CalculatorFormProps) {
  /** Stage 1: both wheels share the same diameter, width and tube type. */
  const updateWheels = (patch: Partial<WheelSpec>) => {
    onChange({
      ...value,
      bike: {
        ...value.bike,
        frontWheel: { ...value.bike.frontWheel, ...patch },
        rearWheel: { ...value.bike.rearWheel, ...patch },
      },
    })
  }

  const updateBike = (patch: Partial<CalculationInput['bike']>) => {
    onChange({ ...value, bike: { ...value.bike, ...patch } })
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <div className="flex flex-col gap-3">
        <p className={GROUP_TITLE_CLASS}>Вес и покрышка</p>
        <NumberField
          id="rider-weight"
          label="Вес райдера, кг"
          min={0}
          onChange={(riderWeightKg) => onChange({ ...value, riderWeightKg })}
          value={value.riderWeightKg}
        />
        <NumberField
          id="bike-weight"
          label="Вес велосипеда, кг"
          min={0}
          onChange={(bikeWeightKg) => updateBike({ bikeWeightKg })}
          value={value.bike.bikeWeightKg}
        />
        <NumberField
          id="gear-weight"
          label="Вес снаряжения, кг"
          min={0}
          onChange={(gearWeightKg) => onChange({ ...value, gearWeightKg })}
          value={value.gearWeightKg}
        />
        <TireWidthField
          id="tire-width"
          label="Ширина покрышки"
          onChange={(tireWidthMm) => updateWheels({ tireWidthMm })}
          onUnitChange={onTireWidthUnitChange}
          tireWidthMm={value.bike.frontWheel.tireWidthMm}
          unit={tireWidthUnit}
        />
      </div>
      <div className="flex flex-col gap-3">
        <p className={GROUP_TITLE_CLASS}>Велосипед и условия</p>
        <SelectField
          id="bike-type"
          label="Тип велосипеда"
          onChange={(bikeType) => updateBike({ bikeType })}
          options={BIKE_TYPE_OPTIONS}
          value={value.bike.bikeType}
        />
        <SelectField
          id="wheel-diameter"
          label="Диаметр колеса"
          onChange={(diameter) => updateWheels({ diameter })}
          options={WHEEL_DIAMETER_OPTIONS}
          value={value.bike.frontWheel.diameter}
        />
        <SelectField
          id="tube-type"
          label="Тип камеры"
          onChange={(tubeType) => updateWheels({ tubeType })}
          options={TUBE_TYPE_OPTIONS}
          value={value.bike.frontWheel.tubeType}
        />
        <SelectField
          id="surface-type"
          label="Покрытие"
          onChange={(surface) => onChange({ ...value, surface })}
          options={SURFACE_TYPE_OPTIONS}
          value={value.surface}
        />
      </div>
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

function NumberField({ id, label, value, min, max, onChange }: NumberFieldProps) {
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

  return (
    <div className={FIELD_CLASS}>
      <label className={STEPPER_LABEL_CLASS} htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center justify-center gap-2">
        <button
          aria-label={`Уменьшить: ${label}`}
          className={STEPPER_BUTTON_CLASS}
          onClick={() => stepBy(-STEPPER_STEP)}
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
            const parsedValue = parseNumberDraft(rawText, value)
            setDraft({ text: rawText, value: parsedValue })
            onChange(parsedValue)
          }}
          type="text"
          value={text}
        />
        <button
          aria-label={`Увеличить: ${label}`}
          className={STEPPER_BUTTON_CLASS}
          onClick={() => stepBy(STEPPER_STEP)}
          type="button"
        >
          +
        </button>
      </div>
    </div>
  )
}
interface TireWidthFieldProps {
  id: string
  label: string
  tireWidthMm: number
  unit: TireWidthUnit
  onChange: (tireWidthMm: number) => void
  onUnitChange: (unit: TireWidthUnit) => void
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



function SelectField<TValue extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: SelectFieldProps<TValue>) {
  return (
    <div className={FIELD_CLASS}>
      <label className={LABEL_CLASS} htmlFor={id}>
        {label}
      </label>
      <select
        className={CONTROL_CLASS}
        id={id}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value)
          if (next !== undefined) {
            onChange(next.value)
          }
        }}
        value={value}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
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

