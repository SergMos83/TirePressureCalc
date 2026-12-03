import {
  CASING_TYPE_OPTIONS,
  RIM_INNER_WIDTH_MAX_MM,
  RIM_INNER_WIDTH_MIN_MM,
  RIM_INNER_WIDTH_STEP_MM,
  RIM_MATERIAL_OPTIONS,
  TUBE_TYPE_OPTIONS,
} from '@/core/defaults'
import { NumberField, PillField, SelectField, TireWidthField, type SelectOption } from './controls'
import type { RimType, TireWidthUnit, WheelPosition, WheelSpec } from '@/types/calculator'

interface WheelCardProps {
  position: WheelPosition
  title: string
  /** Badge in front of the title; defaults to `П` / `З` of the position. */
  badgeLabel?: string
  wheel: WheelSpec
  tireWidthUnit: TireWidthUnit
  onTireWidthUnitChange: (unit: TireWidthUnit) => void
  onWheelChange: (patch: Partial<WheelSpec>) => void
  showUnitToggle?: boolean
  onCopyFromFront?: () => void
}

/** Two-column rim profile buttons with plain-language captions. */
const RIM_TYPE_PILL_OPTIONS: readonly SelectOption<RimType>[] = [
  { value: 'hooked', label: 'С зацепом (Hooked)' },
  { value: 'hookless', label: 'Без зацепа (Hookless)' },
]

/** ETRTO safety note: a hookless bead can only hold a limited pressure. */
const HOOKLESS_HINT = 'Прямые стенки обода — строгий лимит давления до 5.0 BAR (72.5 PSI)'

/**
 * One wheel of the Pro section. The rear card gets `Скопировать с переднего`,
 * so a symmetric setup stays one tap away while asymmetric tuning remains open.
 */
export default function WheelCard({
  position,
  title,
  badgeLabel,
  wheel,
  tireWidthUnit,
  onTireWidthUnitChange,
  onWheelChange,
  showUnitToggle = false,
  onCopyFromFront,
}: WheelCardProps) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-app-border bg-app-bg/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-app-text">
          <span
            aria-hidden="true"
            className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-app-accent px-1 text-xs font-bold text-app-accent-text"
          >
            {badgeLabel ?? (position === 'front' ? 'П' : 'З')}
          </span>
          {title}
        </h3>
        {onCopyFromFront !== undefined && (
          <button
            className="min-h-9 shrink-0 rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-xs leading-snug whitespace-normal text-app-text active:opacity-70"
            onClick={onCopyFromFront}
            type="button"
          >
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
      <PillField
        label="Сетап"
        onChange={(tubeType) => onWheelChange({ tubeType })}
        options={TUBE_TYPE_OPTIONS}
        value={wheel.tubeType}
      />
      <NumberField
        id={`${position}-rim-width`}
        label="Внутр. ширина обода"
        max={RIM_INNER_WIDTH_MAX_MM}
        min={RIM_INNER_WIDTH_MIN_MM}
        onChange={(rimInnerWidthMm) => onWheelChange({ rimInnerWidthMm })}
        step={RIM_INNER_WIDTH_STEP_MM}
        unit="мм"
        value={wheel.rimInnerWidthMm}
      />
      <div className="flex min-w-0 flex-col gap-1.5">
        {/*
          Two-line captions ("С зацепом (Hooked)" / "Без зацепа (Hookless)") wrap
          instead of clipping on a 360 px screen: the pills grow with the text.
        */}
        <PillField
          columns={2}
          label="Тип обода"
          onChange={(rimType) => onWheelChange({ rimType })}
          options={RIM_TYPE_PILL_OPTIONS}
          value={wheel.rimType}
        />
        {wheel.rimType === 'hookless' && (
          <p className="rounded-lg bg-app-caution/10 px-2.5 py-1.5 text-xs leading-relaxed text-app-text text-pretty">
            {HOOKLESS_HINT}
          </p>
        )}
      </div>
      <PillField
        columns={2}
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
