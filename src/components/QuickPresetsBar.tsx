import { QUICK_PRESETS, isQuickPresetActive, type QuickPreset } from '@/core/quickPresets'
import { triggerHapticSelection } from '@/telegram/webApp'
import type { CalculationInput } from '@/types/calculator'

interface QuickPresetsBarProps {
  input: CalculationInput
  onApply: (preset: QuickPreset) => void
}

/**
 * Presets of the top bar, in display order. The folding ("Минивело 20") setup
 * stays in the discipline list but is not part of the bar: three equal columns
 * fit the phone width without horizontal scrolling or clipping.
 */
const BAR_PRESET_IDS: readonly string[] = ['road-28', 'gravel-40', 'mtb-225']

/** Short captions — a third of a phone screen leaves ~100 px for the label. */
const BAR_PRESET_LABELS: Readonly<Record<string, string>> = {
  'road-28': 'Шоссе 28',
  'gravel-40': 'Грэвел 40',
  'mtb-225': 'МТБ 2.25"',
}

interface BarPreset {
  readonly preset: QuickPreset
  readonly label: string
}

const BAR_PRESETS: readonly BarPreset[] = BAR_PRESET_IDS.flatMap<BarPreset>((id) => {
  const preset = QUICK_PRESETS.find((candidate) => candidate.id === id)
  const label = BAR_PRESET_LABELS[id]
  return preset === undefined || label === undefined ? [] : [{ preset, label }]
})

const ACTIVE_BUTTON_CLASS =
  'min-h-10 rounded-xl border border-app-accent bg-app-accent px-2 text-sm leading-tight font-semibold break-words text-app-accent-text'
const IDLE_BUTTON_CLASS =
  'min-h-10 rounded-xl border border-app-border bg-app-surface px-2 text-sm leading-tight break-words text-app-text active:opacity-70'

/** Three equal one-tap setups right under the header. */
export default function QuickPresetsBar({ input, onApply }: QuickPresetsBarProps) {
  return (
    <nav aria-label="Быстрые пресеты" className="grid grid-cols-3 gap-2">
      {BAR_PRESETS.map(({ preset, label }) => {
        const isActive = isQuickPresetActive(input, preset)
        return (
          <button
            aria-pressed={isActive}
            className={isActive ? ACTIVE_BUTTON_CLASS : IDLE_BUTTON_CLASS}
            key={preset.id}
            onClick={() => {
              triggerHapticSelection()
              onApply(preset)
            }}
            type="button"
          >
            {label}
          </button>
        )
      })}
    </nav>
  )
}
