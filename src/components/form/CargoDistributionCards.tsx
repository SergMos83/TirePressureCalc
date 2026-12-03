import { LUGGAGE_DISTRIBUTION_OPTIONS } from '@/core/defaults'
import { triggerHapticSelection } from '@/telegram/webApp'
import CargoLoadDiagram from './CargoLoadDiagram'
import { LABEL_CLASS } from './controls'
import type { BikeType, LuggageDistribution } from '@/types/calculator'

/**
 * Visual `Распределение груза` selector — a Pro-mode control.
 *
 * Every stored distribution (`@/core/defaults`) becomes a tappable card with a
 * bike schematic showing where the mass sits, instead of a `<select>`: the
 * position of the luggage is the whole point of the option, so it is faster to
 * recognise a drawing than to read a long label.
 */

/** Card captions: a half-width card leaves ~90 px per line. */
const SHORT_LABELS: Record<LuggageDistribution, string> = {
  bikepacking: 'Байкпакинг',
  rear_rack: 'Задний багажник',
  full_touring: 'Спереди и сзади',
  front_cargo: 'Передний груз',
}

const ACTIVE_CARD_CLASS =
  'flex min-h-[78px] flex-col items-center justify-center gap-1.5 rounded-xl border border-app-accent bg-app-accent/10 px-2 py-2 text-center text-xs leading-tight font-semibold text-app-text active:opacity-80'
const IDLE_CARD_CLASS =
  'flex min-h-[78px] flex-col items-center justify-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-2 py-2 text-center text-xs leading-tight text-app-text active:opacity-70'

interface CargoDistributionCardsProps {
  bikeType: BikeType
  value: LuggageDistribution
  onChange: (next: LuggageDistribution) => void
}

export default function CargoDistributionCards({
  bikeType,
  value,
  onChange,
}: CargoDistributionCardsProps) {
  const handleSelect = (next: LuggageDistribution) => {
    if (next === value) {
      return
    }
    triggerHapticSelection()
    onChange(next)
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className={`${LABEL_CLASS} mb-1.5`}>Распределение груза</legend>
      <div className="grid grid-cols-2 items-stretch gap-2">
        {LUGGAGE_DISTRIBUTION_OPTIONS.map((option) => {
          const isActive = option.value === value
          return (
            <button
              aria-pressed={isActive}
              className={isActive ? ACTIVE_CARD_CLASS : IDLE_CARD_CLASS}
              key={option.value}
              onClick={() => handleSelect(option.value)}
              type="button"
            >
              <CargoLoadDiagram
                bikeType={bikeType}
                distribution={option.value}
                isActive={isActive}
              />
              <span className="break-words">{SHORT_LABELS[option.value]}</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
