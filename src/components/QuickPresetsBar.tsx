import { QUICK_PRESETS, isQuickPresetActive, type QuickPreset } from '@/core/quickPresets'
import { triggerHapticSelection } from '@/telegram/webApp'
import type { CalculationInput } from '@/types/calculator'

interface QuickPresetsBarProps {
  input: CalculationInput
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
        const isActive = isQuickPresetActive(input, preset)
        return (
          <button
            aria-pressed={isActive}
            className={isActive ? PRESET_BUTTON_ACTIVE_CLASS : PRESET_BUTTON_INACTIVE_CLASS}
            key={preset.id}
            onClick={() => {
              triggerHapticSelection()
              onApply(preset)
            }}
            type="button"
          >
            {preset.label}
          </button>
        )
      })}
    </nav>
  )
}
