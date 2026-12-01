import { useState } from 'react'
import {
  BIKE_TYPE_OPTIONS,
  SURFACE_TYPE_OPTIONS,
  TUBE_TYPE_OPTIONS,
  WHEEL_DIAMETER_OPTIONS,
} from '@/core/defaults'
import type { CalculationInput, WheelSpec } from '@/types/calculator'

/**
 * Minimalist input form for the pressure calculator (Stage 1).
 *
 * The form is controlled: every edit is reported through `onChange` as a new
 * immutable `CalculationInput`. The only local state is the raw text of number
 * inputs, so partially typed values (e.g. `72.`) stay editable.
 */

interface CalculatorFormProps {
  value: CalculationInput
  onChange: (next: CalculationInput) => void
  onSubmit: () => void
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

const TIRE_WIDTH_MIN_MM = 18
const TIRE_WIDTH_MAX_MM = 120

/** Step applied by the − / + buttons of every numeric field. */
const STEPPER_STEP = 0.5

const FIELD_CLASS = 'flex flex-col gap-1'
const LABEL_CLASS = 'text-sm text-slate-300'
const STEPPER_LABEL_CLASS = 'text-center text-sm text-slate-300'
const CONTROL_CLASS = 'w-full rounded border border-slate-600 bg-slate-900 p-2 text-slate-100'
const STEPPER_BUTTON_CLASS =
  'h-10 w-10 rounded border border-slate-600 bg-slate-800 text-lg leading-none text-slate-100 active:bg-slate-700'
const STEPPER_INPUT_CLASS =
  'h-10 w-20 rounded border border-slate-600 bg-slate-900 text-center font-medium text-slate-100'
const GROUP_TITLE_CLASS = 'text-xs font-semibold tracking-wide text-slate-400 uppercase'

export default function CalculatorForm({ value, onChange, onSubmit }: CalculatorFormProps) {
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
        <NumberField
          id="tire-width"
          label="Ширина покрышки, мм"
          max={TIRE_WIDTH_MAX_MM}
          min={TIRE_WIDTH_MIN_MM}
          onChange={(tireWidthMm) => updateWheels({ tireWidthMm })}
          value={value.bike.frontWheel.tireWidthMm}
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
      <button className="rounded border border-slate-500 bg-slate-800 p-2 font-medium" type="submit">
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
            const rawText = event.target.value
            const parsedValue = parseDraft(rawText, value)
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

/** `''` means "cleared field" → 0; malformed input keeps the previous value. */
function parseDraft(raw: string, fallback: number): number {
  if (raw.trim() === '') {
    return 0
  }
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : fallback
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

