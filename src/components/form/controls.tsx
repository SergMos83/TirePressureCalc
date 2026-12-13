import { useState, type ReactNode } from 'react'
import { getTireWidthUnitOptions } from '@/core/defaults'
import { DEFAULT_LOCALE, getTranslations, type Locale } from '@/core/i18n'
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
import type { TireWidthUnit } from '@/types/calculator'

/**
 * Instrument-style form primitives shared by the calculator screen.
 *
 * Every numeric field is a `type="text"` + `inputMode="decimal"` input, so the
 * comma of Russian mobile keyboards is accepted (see `@/core/tireWidth`). The
 * only local state is the raw text of a number input, so partially typed values
 * such as `72.` stay editable while the parent stays the source of truth.
 */

export interface SelectOption<TValue extends string> {
  readonly value: TValue
  readonly label: string
}

export interface SelectGroup<TValue extends string> {
  readonly label: string
  readonly options: readonly SelectOption<TValue>[]
}

export const CARD_CLASS = 'flex flex-col gap-4 rounded-2xl border border-app-border bg-app-surface p-4'
export const GROUP_TITLE_CLASS = 'text-xs font-semibold tracking-wider text-app-muted uppercase'
export const LABEL_CLASS = 'text-sm text-app-muted'
export const HINT_CLASS = 'text-xs leading-relaxed text-app-muted text-pretty'

const STEPPER_SHELL_CLASS =
  'flex min-h-12 min-w-0 items-stretch overflow-hidden rounded-xl border border-app-border bg-app-bg focus-within:border-app-accent'
const STEPPER_BUTTON_CLASS =
  'grid min-h-[48px] min-w-[56px] shrink-0 place-items-center px-1 text-xl leading-none font-semibold text-app-text transition-colors active:bg-app-accent active:text-app-accent-text sm:min-w-[64px]'
const STEPPER_INPUT_CLASS =
  'w-full min-w-0 bg-transparent text-center text-lg font-semibold tabular-nums text-app-text outline-none'

/** Increment of the − / + buttons for weights (temperature / rim pass their own). */
const DEFAULT_STEP = 0.5

interface StepperShellProps {
  label: string
  locale: Locale
  unit?: string
  onDecrement: () => void
  onIncrement: () => void
  children: ReactNode
}

/** `[ − | value unit | + ]` pill with 48 px tall, finger-sized buttons. */
function StepperShell({
  label,
  locale,
  unit,
  onDecrement,
  onIncrement,
  children,
}: StepperShellProps) {
  const t = getTranslations(locale)
  const decreaseLabel = t.decreaseAria(label)
  const increaseLabel = t.increaseAria(label)

  return (
    <div className={STEPPER_SHELL_CLASS}>
      <button
        aria-label={decreaseLabel}
        className={STEPPER_BUTTON_CLASS}
        onClick={onDecrement}
        type="button"
      >
        <span aria-hidden="true">−</span>
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-1 border-x border-app-border px-2">
        {children}
        {unit !== undefined && (
          <span className="shrink-0 rounded-md bg-app-surface px-1.5 py-0.5 text-xs font-medium text-app-muted">
            {unit}
          </span>
        )}
      </div>
      <button
        aria-label={increaseLabel}
        className={STEPPER_BUTTON_CLASS}
        onClick={onIncrement}
        type="button"
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  )
}

interface NumberFieldProps {
  id: string
  label: string
  value: number
  unit?: string
  min?: number
  max?: number
  step?: number
  /** `row`: label left, stepper right (mass card). `stacked`: label on top. */
  layout?: 'row' | 'stacked'
  /** Keeps a leading minus so negative temperatures can be typed. */
  allowNegative?: boolean
  /** Language of the stepper aria labels (`ru` by default). */
  locale?: Locale
  onChange: (next: number) => void
}

interface NumberDraft {
  readonly text: string
  readonly value: number
}

export function NumberField({
  id,
  label,
  value,
  unit,
  min,
  max,
  step = DEFAULT_STEP,
  layout = 'stacked',
  allowNegative = false,
  locale = DEFAULT_LOCALE,
  onChange,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<NumberDraft>(() => ({ text: String(value), value }))

  // Re-sync the text when the parent replaces the value (preset/reset); partially
  // typed input such as `72.` is kept because its parsed value still matches.
  const text = draft.value === value ? draft.text : String(value)

  const stepBy = (delta: number) => {
    const next = clampAndRound(value + delta, min, max)
    setDraft({ text: String(next), value: next })
    onChange(next)
    if (next !== value) {
      triggerHapticImpact('light')
    }
  }

  const handleTextChange = (raw: string) => {
    const sanitized = allowNegative ? sanitizeSignedDecimalText(raw) : sanitizeDecimalText(raw)
    const parsedValue = parseNumberDraft(sanitized, value)
    setDraft({ text: sanitized, value: parsedValue })
    onChange(parsedValue)
  }

  const stepper = (
    <StepperShell
      label={label}
      locale={locale}
      onDecrement={() => stepBy(-step)}
      onIncrement={() => stepBy(step)}
      unit={unit}
    >
      <input
        className={STEPPER_INPUT_CLASS}
        id={id}
        inputMode="decimal"
        onChange={(event) => handleTextChange(event.target.value)}
        type="text"
        value={text}
      />
    </StepperShell>
  )

  if (layout === 'row') {
    // The 56 px buttons need the whole bar on a phone, so the label moves above
    // the stepper there and only sits on the left from `sm` up.
    return (
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <label className="min-w-0 text-sm text-app-text" htmlFor={id}>
          {label}
        </label>
        <div className="w-full sm:w-60 sm:shrink-0">{stepper}</div>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={LABEL_CLASS} htmlFor={id}>
        {label}
      </label>
      {stepper}
    </div>
  )
}

interface TireWidthFieldProps {
  id: string
  label: string
  tireWidthMm: number
  unit: TireWidthUnit
  /** Active UI language: unit captions and aria labels follow it. */
  locale: Locale
  /** Hidden on the rear card: the unit is a single, app-wide preference. */
  showUnitToggle?: boolean
  onChange: (tireWidthMm: number) => void
  onUnitChange: (unit: TireWidthUnit) => void
}

interface TireWidthDraft {
  readonly text: string
  readonly tireWidthMm: number
  readonly unit: TireWidthUnit
}

/**
 * Tire width stepper with a `мм | дюймы` toggle. The model value stays in mm:
 * the unit only decides the displayed text and the step, so switching is
 * loss-free and never rewrites `tireWidthMm`.
 */
export function TireWidthField({
  id,
  label,
  tireWidthMm,
  unit,
  locale,
  showUnitToggle = true,
  onChange,
  onUnitChange,
}: TireWidthFieldProps) {
  const t = getTranslations(locale)
  const [draft, setDraft] = useState<TireWidthDraft>(() => ({
    text: formatTireWidth(tireWidthMm, unit),
    tireWidthMm,
    unit,
  }))

  const text =
    draft.tireWidthMm === tireWidthMm && draft.unit === unit
      ? draft.text
      : formatTireWidth(tireWidthMm, unit)

  const stepBy = (direction: 1 | -1) => {
    const step = unit === 'mm' ? TIRE_WIDTH_STEP_MM : TIRE_WIDTH_STEP_INCHES
    const next = stepTireWidth(tireWidthMm, unit, direction * step)
    setDraft({ text: formatTireWidth(next, unit), tireWidthMm: next, unit })
    if (next !== tireWidthMm) {
      onChange(next)
      triggerHapticImpact('light')
    }
  }

  const handleUnitChange = (nextUnit: TireWidthUnit) => {
    if (nextUnit === unit) {
      return
    }
    triggerHapticSelection()
    onUnitChange(nextUnit)
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className={LABEL_CLASS} htmlFor={id}>
          {label}
        </label>
        {showUnitToggle && (
          <div
            aria-label={t.tireWidthUnitAriaLabel}
            className="flex shrink-0 gap-0.5 rounded-lg border border-app-border bg-app-bg p-0.5"
            role="group"
          >
            {getTireWidthUnitOptions(locale).map((option) => (
              <button
                aria-pressed={option.value === unit}
                className={
                  option.value === unit
                    ? 'rounded-md bg-app-accent px-2.5 py-1 text-xs leading-tight font-semibold text-app-accent-text'
                    : 'rounded-md px-2.5 py-1 text-xs leading-tight text-app-muted active:opacity-70'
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
      <StepperShell
        label={label}
        locale={locale}
        onDecrement={() => stepBy(-1)}
        onIncrement={() => stepBy(1)}
        unit={t.tireWidthUnits[unit]}
      >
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
      </StepperShell>
    </div>
  )
}

interface SegmentedFieldProps<TValue extends string> {
  ariaLabel: string
  value: TValue
  options: readonly SelectOption<TValue>[]
  onChange: (next: TValue) => void
}

/** Elevated segmented control (mode switch, ride priority, MTB frame). */
export function SegmentedField<TValue extends string>({
  ariaLabel,
  value,
  options,
  onChange,
}: SegmentedFieldProps<TValue>) {
  return (
    <div
      aria-label={ariaLabel}
      className="flex gap-1 rounded-xl border border-app-border bg-app-bg p-1"
      role="group"
    >
      {options.map((option) => {
        const isActive = option.value === value
        return (
          <button
            aria-pressed={isActive}
            className={
              isActive
                ? 'min-h-10 flex-1 rounded-lg bg-app-accent px-2 text-sm leading-tight font-semibold text-app-accent-text shadow-sm'
                : 'min-h-10 flex-1 rounded-lg px-2 text-sm leading-tight text-app-muted transition-colors active:bg-app-surface'
            }
            key={option.value}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

interface PillFieldProps<TValue extends string> {
  label: string
  value: TValue
  options: readonly SelectOption<TValue>[]
  columns?: 2 | 3
  onChange: (next: TValue) => void
}

/** Labelled grid of pill buttons — the short-list replacement for a `<select>`. */
export function PillField<TValue extends string>({
  label,
  value,
  options,
  columns = 2,
  onChange,
}: PillFieldProps<TValue>) {
  const handleSelect = (next: TValue) => {
    if (next === value) {
      return
    }
    triggerHapticSelection()
    onChange(next)
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className={`${LABEL_CLASS} mb-1.5`}>{label}</legend>
      <div
        className={
          columns === 3 ? 'grid grid-cols-3 items-stretch gap-2' : 'grid grid-cols-2 items-stretch gap-2'
        }
      >
        {options.map((option) => {
          const isActive = option.value === value
          return (
            <button
              aria-pressed={isActive}
              className={
                isActive
                  ? 'min-h-[46px] h-auto rounded-xl border border-app-accent bg-app-accent px-2.5 py-2 text-sm leading-tight font-semibold whitespace-normal break-words text-app-accent-text'
                  : 'min-h-[46px] h-auto rounded-xl border border-app-border bg-app-bg px-2.5 py-2 text-sm leading-tight whitespace-normal break-words text-app-text active:opacity-70'
              }
              key={option.value}
              onClick={() => handleSelect(option.value)}
              type="button"
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

interface SwitchFieldProps {
  label: string
  checked: boolean
  /** Explains the current state; rendered under the switch when provided. */
  hint?: string
  onChange: (next: boolean) => void
}

/** Label + iOS-style switch (rim-inflation estimate, unified wheel setup). */
export function SwitchField({ label, checked, hint, onChange }: SwitchFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <button
        aria-checked={checked}
        className="flex min-h-11 items-center justify-between gap-3 text-left text-sm text-app-text"
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      >
        <span className="min-w-0">{label}</span>
        <span
          aria-hidden="true"
          className={
            checked
              ? 'flex h-7 w-12 shrink-0 items-center justify-end rounded-full bg-app-accent p-0.5'
              : 'flex h-7 w-12 shrink-0 items-center justify-start rounded-full border border-app-border bg-app-bg p-0.5'
          }
        >
          <span className="size-6 rounded-full bg-app-surface shadow" />
        </span>
      </button>
      {hint !== undefined && <p className={HINT_CLASS}>{hint}</p>}
    </div>
  )
}

interface SelectFieldProps<TValue extends string> {
  id: string
  label: string
  value: TValue
  options: readonly SelectOption<TValue>[]
  /** Grouped list (rendered as `<optgroup>`s); wins over `options` when set. */
  groups?: readonly SelectGroup<TValue>[]
  onChange: (next: TValue) => void
}

export function SelectField<TValue extends string>({
  id,
  label,
  value,
  options,
  groups,
  onChange,
}: SelectFieldProps<TValue>) {
  const selectableOptions =
    groups === undefined ? options : groups.flatMap((group) => group.options)

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={LABEL_CLASS} htmlFor={id}>
        {label}
      </label>
      <NativeSelect
        id={id}
        onChange={(raw) => {
          const next = selectableOptions.find((option) => option.value === raw)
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
      </NativeSelect>
    </div>
  )
}

interface NativeSelectProps {
  id?: string
  ariaLabel?: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}

/** Native `<select>` (best mobile picker) restyled with a chevron. */
export function NativeSelect({ id, ariaLabel, value, onChange, children }: NativeSelectProps) {
  return (
    <div className="relative">
      <select
        aria-label={ariaLabel}
        className="h-11 w-full appearance-none rounded-xl border border-app-border bg-app-bg pr-10 pl-3 text-base text-app-text outline-none focus:border-app-accent"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-app-muted"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  )
}

/** `''` means "cleared field" → 0; malformed input keeps the previous value. */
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
