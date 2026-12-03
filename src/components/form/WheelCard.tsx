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
  wheel: WheelSpec
  tireWidthUnit: TireWidthUnit
  onTireWidthUnitChange: (unit: TireWidthUnit) => void
  onWheelChange: (patch: Partial<WheelSpec>) => void
  showUnitToggle?: boolean
  onCopyFromFront?: () => void
}

/** Pill-sized rim profile labels (the long ETRTO names live in the select list). */
const RIM_TYPE_PILL_OPTIONS: readonly SelectOption<RimType>[] = [
  { value: 'hooked', label: 'Hooked' },
  { value: 'hookless', label: 'Hookless' },
]

/**
 * One wheel of the Pro section. The rear card gets `Скопировать с переднего`,
 * so a symmetric setup stays one tap away while asymmetric tuning remains open.
 */
export default function WheelCard({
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
    <div className="flex flex-col gap-4 rounded-2xl border border-app-border bg-app-bg/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-app-text">
          <span
            aria-hidden="true"
            className="grid size-6 place-items-center rounded-md bg-app-accent text-xs font-bold text-app-accent-text"
          >
            {position === 'front' ? 'П' : 'З'}
          </span>
          {title}
        </h3>
        {onCopyFromFront !== undefined && (
          <button
            className="min-h-9 shrink-0 rounded-lg border border-app-border bg-app-surface px-2.5 text-xs text-app-text active:opacity-70"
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
      <PillField
        columns={2}
        label="Тип обода"
        onChange={(rimType) => onWheelChange({ rimType })}
        options={RIM_TYPE_PILL_OPTIONS}
        value={wheel.rimType}
      />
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
