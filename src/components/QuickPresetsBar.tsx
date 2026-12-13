<<<<<<< HEAD
=======
import { getTranslations, type Locale } from '@/core/i18n'
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
import { QUICK_PRESETS, isQuickPresetActive, type QuickPreset } from '@/core/quickPresets'
import { triggerHapticSelection } from '@/telegram/webApp'
import type { CalculationInput } from '@/types/calculator'

interface QuickPresetsBarProps {
  input: CalculationInput
<<<<<<< HEAD
  onApply: (preset: QuickPreset) => void
}

const PRESET_BUTTON_BASE_CLASS =
  'min-h-10 rounded border px-3 text-sm whitespace-nowrap active:opacity-70'
const PRESET_BUTTON_ACTIVE_CLASS = `${PRESET_BUTTON_BASE_CLASS} border-app-accent bg-app-accent font-medium text-app-accent-text`
const PRESET_BUTTON_INACTIVE_CLASS = `${PRESET_BUTTON_BASE_CLASS} border-app-border bg-app-surface text-app-text`

/**
 * One-tap discipline setups right under the header.
 *
 * Presentational only: the active chip mirrors the form state, and the tap is
 * reported upwards (`onApply`), which also owns the analytics event.
 */
export default function QuickPresetsBar({ input, onApply }: QuickPresetsBarProps) {
  return (
    <nav aria-label="Быстрые пресеты" className="flex flex-wrap gap-2">
      {QUICK_PRESETS.map((preset) => {
=======
  /** Active UI language of the captions. */
  locale: Locale
  onApply: (preset: QuickPreset) => void
}

/**
 * Presets of the top bar, in display order. The folding ("Минивело 20") setup
 * stays in the discipline list but is not part of the bar: three equal columns
 * fit the phone width without horizontal scrolling or clipping.
 */
const BAR_PRESET_IDS: readonly string[] = ['road-28', 'gravel-40', 'mtb-225']

interface BarPreset {
  readonly preset: QuickPreset
  readonly label: string
}

/** Short captions from the dictionary — a third of a phone screen is narrow. */
function buildBarPresets(labelFor: (id: string) => string | undefined): readonly BarPreset[] {
  return BAR_PRESET_IDS.flatMap<BarPreset>((id) => {
    const preset = QUICK_PRESETS.find((candidate) => candidate.id === id)
    const label = labelFor(id)
    return preset === undefined || label === undefined ? [] : [{ preset, label }]
  })
}

const ACTIVE_BUTTON_CLASS =
  'min-h-10 rounded-xl border border-app-accent bg-app-accent px-2 text-sm leading-tight font-semibold break-words text-app-accent-text'
const IDLE_BUTTON_CLASS =
  'min-h-10 rounded-xl border border-app-border bg-app-surface px-2 text-sm leading-tight break-words text-app-text active:opacity-70'

/** Three equal one-tap setups right under the header. */
export default function QuickPresetsBar({ input, locale, onApply }: QuickPresetsBarProps) {
  const t = getTranslations(locale)
  const presetLabels: Readonly<Record<string, string>> = {
    'road-28': t.presetRoad,
    'gravel-40': t.presetGravel,
    'mtb-225': t.presetMtb,
  }

  return (
    <nav aria-label={t.quickPresetsAriaLabel} className="grid grid-cols-3 gap-2">
      {buildBarPresets((id) => presetLabels[id]).map(({ preset, label }) => {
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
        const isActive = isQuickPresetActive(input, preset)
        return (
          <button
            aria-pressed={isActive}
<<<<<<< HEAD
            className={isActive ? PRESET_BUTTON_ACTIVE_CLASS : PRESET_BUTTON_INACTIVE_CLASS}
=======
            className={isActive ? ACTIVE_BUTTON_CLASS : IDLE_BUTTON_CLASS}
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
            key={preset.id}
            onClick={() => {
              triggerHapticSelection()
              onApply(preset)
            }}
            type="button"
          >
<<<<<<< HEAD
            {preset.label}
=======
            {label}
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
          </button>
        )
      })}
    </nav>
  )
}
