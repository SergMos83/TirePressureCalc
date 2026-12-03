import { QUICK_PRESETS, isQuickPresetActive, type QuickPreset } from '@/core/quickPresets'
import { triggerHapticSelection } from '@/telegram/webApp'
import type { CalculationInput } from '@/types/calculator'

interface QuickPresetsBarProps {
  input: CalculationInput
  onApply: (preset: QuickPreset) => void
}

/** Horizontally scrolling one-tap setups right under the header. */
export default function QuickPresetsBar({ input, onApply }: QuickPresetsBarProps) {
  return (
    <nav aria-label="Быстрые пресеты" className="-mx-4">
      <ul className="no-scrollbar flex snap-x gap-2 overflow-x-auto px-4 py-0.5">
        {QUICK_PRESETS.map((preset) => {
          const isActive = isQuickPresetActive(input, preset)
          return (
            <li className="shrink-0 snap-start" key={preset.id}>
              <button
                aria-pressed={isActive}
                className={
                  isActive
                    ? 'min-h-10 rounded-full border border-app-accent bg-app-accent px-4 text-sm font-semibold whitespace-nowrap text-app-accent-text'
                    : 'min-h-10 rounded-full border border-app-border bg-app-surface px-4 text-sm whitespace-nowrap text-app-text active:opacity-70'
                }
                onClick={() => {
                  triggerHapticSelection()
                  onApply(preset)
                }}
                type="button"
              >
                {preset.label}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
