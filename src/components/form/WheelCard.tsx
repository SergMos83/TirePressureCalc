import {
  RIM_INNER_WIDTH_MAX_MM,
  RIM_INNER_WIDTH_MIN_MM,
  RIM_INNER_WIDTH_STEP_MM,
  getCasingTypeOptions,
  getRimMaterialOptions,
  getRimTypeOptions,
  getTubeTypeOptions,
} from '@/core/defaults'
import { getTranslations, type Locale } from '@/core/i18n'
import { NumberField, PillField, SelectField, TireWidthField } from './controls'
import type { TireWidthUnit, WheelPosition, WheelSpec } from '@/types/calculator'

interface WheelCardProps {
  position: WheelPosition
  title: string
  /** Badge in front of the title; defaults to the front / rear badge of the locale. */
  badgeLabel?: string
  /** Active UI language — every caption and option label follows it. */
  locale: Locale
  wheel: WheelSpec
  tireWidthUnit: TireWidthUnit
  onTireWidthUnitChange: (unit: TireWidthUnit) => void
  onWheelChange: (patch: Partial<WheelSpec>) => void
  showUnitToggle?: boolean
  onCopyFromFront?: () => void
}

/**
 * One wheel of the Pro section. The rear card gets the "copy from the front"
 * action, so a symmetric setup stays one tap away while asymmetric tuning
 * remains open.
 */
export default function WheelCard({
  position,
  title,
  badgeLabel,
  locale,
  wheel,
  tireWidthUnit,
  onTireWidthUnitChange,
  onWheelChange,
  showUnitToggle = false,
  onCopyFromFront,
}: WheelCardProps) {
  const t = getTranslations(locale)

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-app-border bg-app-bg/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-app-text">
          <span
            aria-hidden="true"
            className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-app-accent px-1 text-xs font-bold text-app-accent-text"
          >
            {badgeLabel ?? (position === 'front' ? t.frontBadge : t.rearBadge)}
          </span>
          {title}
        </h3>
        {onCopyFromFront !== undefined && (
          <button
            className="min-h-9 shrink-0 rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-xs leading-tight whitespace-normal text-app-text active:opacity-70"
            onClick={onCopyFromFront}
            type="button"
          >
            {t.copyFromFront}
          </button>
        )}
      </div>
      <TireWidthField
        id={`${position}-tire-width`}
        label={t.tireWidth}
        locale={locale}
        onChange={(tireWidthMm) => onWheelChange({ tireWidthMm })}
        onUnitChange={onTireWidthUnitChange}
        showUnitToggle={showUnitToggle}
        tireWidthMm={wheel.tireWidthMm}
        unit={tireWidthUnit}
      />
      <PillField
        label={t.tireSetupLabel}
        onChange={(tubeType) => onWheelChange({ tubeType })}
        options={getTubeTypeOptions(locale)}
        value={wheel.tubeType}
      />
      <NumberField
        id={`${position}-rim-width`}
        label={t.rimInnerWidthLabel}
        locale={locale}
        max={RIM_INNER_WIDTH_MAX_MM}
        min={RIM_INNER_WIDTH_MIN_MM}
        onChange={(rimInnerWidthMm) => onWheelChange({ rimInnerWidthMm })}
        step={RIM_INNER_WIDTH_STEP_MM}
        unit={t.mmUnit}
        value={wheel.rimInnerWidthMm}
      />
      <div className="flex min-w-0 flex-col gap-1.5">
        {/*
          Two-line captions ("С зацепом (Hooked)" / "Без зацепа (Hookless)") wrap
          instead of clipping on a 360 px screen: the pills grow with the text.
        */}
        <PillField
          columns={2}
          label={t.rimTypeLabel}
          onChange={(rimType) => onWheelChange({ rimType })}
          options={getRimTypeOptions(locale)}
          value={wheel.rimType}
        />
        {wheel.rimType === 'hookless' && (
          <p className="rounded-lg bg-app-caution/10 px-2.5 py-1.5 text-xs leading-relaxed text-app-text text-pretty">
            {t.hooklessHint}
          </p>
        )}
      </div>
      <PillField
        columns={2}
        label={t.rimMaterialLabel}
        onChange={(rimMaterial) => onWheelChange({ rimMaterial })}
        options={getRimMaterialOptions(locale)}
        value={wheel.rimMaterial}
      />

      <SelectField
        id={`${position}-casing-type`}
        label={t.casingLabel}
        onChange={(casingType) => onWheelChange({ casingType })}
        options={getCasingTypeOptions(locale)}
        value={wheel.casingType}
      />
    </div>
  )
}
