import { useEffect, useRef, useState } from 'react'
import CalculatorForm from '@/components/CalculatorForm'
import QuickPresetsBar from '@/components/QuickPresetsBar'
import ResultDisplay from '@/components/ResultDisplay'
import { FEEDBACK_BOT_URL } from '@/core/appInfo'
import { createDefaultInput } from '@/core/bikeProfile'
import { calculateTirePressure } from '@/core/calculator'
import { DEFAULT_TIRE_WIDTH_UNIT } from '@/core/defaults'
import { applyQuickPreset, type QuickPreset } from '@/core/quickPresets'
import { useSavedBikes } from '@/hooks/useSavedBikes'
import { initTelegramWebApp, openTelegramLink, triggerHapticNotification } from '@/telegram/webApp'
import type { CalculationInput, PressureResult, PressureUnit, TireWidthUnit } from '@/types/calculator'
import { trackPressureEvent } from '@/utils/telemetry'

/**
 * Single-screen prototype (Stage 1).
 *
 * Responsibilities: Telegram-safe bootstrap, user profile restore/persist via
 * `@/hooks/useSavedBikes`, the quick-discipline strip, and the form →
 * calculation → result wiring. All domain math lives in `@/core/calculator`.
 */

// Colors come from the Telegram palette (`--tg-theme-*`, see `index.css`) with
// desktop fallbacks, so the app follows the client's light/dark theme.
const CONTROL_CLASS = 'w-full rounded border border-app-border bg-app-surface p-2 text-app-text'
const BUTTON_CLASS =
  'flex-1 rounded border border-app-border bg-app-surface p-2 text-sm text-app-text active:opacity-80'
const COMPACT_BUTTON_CLASS =
  'flex-1 rounded border border-app-border bg-app-surface px-2 py-1 text-xs text-app-text active:opacity-80'
/** "Обновить" gets the accent fill while the form differs from the preset. */
const COMPACT_UPDATE_BUTTON_CLASS =
  'flex-1 rounded border border-app-accent bg-app-accent px-2 py-1 text-xs font-medium text-app-accent-text active:opacity-80'
const COMPACT_DANGER_BUTTON_CLASS =
  'flex-1 rounded border border-red-500/60 bg-app-surface px-2 py-1 text-xs text-red-500 active:opacity-80'
/** Footer feedback link: quiet by design, so it never competes with the form CTA. */
const FEEDBACK_LINK_CLASS =
  'rounded px-2 py-1 text-xs text-app-muted underline underline-offset-2 active:opacity-70'

function App() {
  const [input, setInput] = useState<CalculationInput>(() => createDefaultInput())
  const [result, setResult] = useState<PressureResult | null>(null)
  // The result is rendered above the submit button, so it can be scrolled into view.
  const resultRef = useRef<HTMLDivElement | null>(null)

  // Telegram SDK must be initialized outside of the render phase. Analytics go
  // after it, so `app_open` already carries the init data of the current user.
  useEffect(() => {
    initTelegramWebApp()
    trackPressureEvent('app_open')
  }, [])

  /** A fresh form state always drops the result of the previous setup. */
  const handleInputChange = (next: CalculationInput) => {
    setInput(next)
    setResult(null)
  }

  // Saved-bike presets own the profile state and its persistence.
  const {
    userData,
    selectedBike,
    hasUnsavedChanges,
    persistUserData,
    handleSelectBike,
    handleSaveNewBike,
    handleUpdateBike,
    handleRenameBike,
    handleDeleteBike,
    handleReset,
  } = useSavedBikes({ input, onApplyInput: handleInputChange })

  const unit: PressureUnit = userData.preferredUnit
  const tireWidthUnit: TireWidthUnit = userData.preferredTireWidthUnit ?? DEFAULT_TIRE_WIDTH_UNIT

  const handleSubmit = () => {
    setResult(calculateTirePressure(input))
    // Tactile confirmation that the result on screen is fresh.
    triggerHapticNotification('success')
    // Persists riderWeightKg along with the unchanged preferredUnit and lastSelectedBikeId.
    persistUserData({ ...userData, riderWeightKg: input.riderWeightKg })
    // The result sits above the button: bring it into view once the commit has painted.
    requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }

  const handleToggleUnit = () => {
    const nextUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'
    persistUserData({ ...userData, preferredUnit: nextUnit })
  }

  /** Display-only preference: the stored tire width in mm is left untouched. */
  const handleTireWidthUnitChange = (nextUnit: TireWidthUnit) => {
    if (nextUnit === tireWidthUnit) {
      return
    }
    persistUserData({ ...userData, preferredTireWidthUnit: nextUnit })
  }

  /** Quick discipline preset: applies the setup and reports the funnel step. */
  const handleApplyQuickPreset = (preset: QuickPreset) => {
    handleInputChange(applyQuickPreset(input, preset))
    trackPressureEvent('preset_select', { preset_id: preset.id, bike_type: preset.bikeType })
  }

  /**
   * Bug reports and ideas go through the bot, not the mini app: the deep link
   * sends `/start feedback`, which the webhook answers with a reply prompt.
   */
  const handleOpenFeedback = () => {
    openTelegramLink(FEEDBACK_BOT_URL)
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 bg-app-bg p-4 text-app-text">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">Давление в покрышках</h1>
        <p className="text-xs text-app-muted">
          Расчёт по весу и покрышке — точная настройка в Pro
        </p>
      </header>

      <QuickPresetsBar input={input} onApply={handleApplyQuickPreset} />

      <section className="flex flex-col gap-2">
        <select
          className={CONTROL_CLASS}
          onChange={(event) => handleSelectBike(event.target.value)}
          value={userData.lastSelectedBikeId ?? ''}
        >
          <option value="">Новый / Текущий расчет</option>
          {userData.savedBikes.map((bike) => (
            <option key={bike.id} value={bike.id}>
              {bike.name}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button className={BUTTON_CLASS} onClick={handleSaveNewBike} type="button">
            Сохранить новый
          </button>
          <button className={BUTTON_CLASS} onClick={handleReset} type="button">
            Сброс
          </button>
        </div>
        {selectedBike !== null && (
          <div className="flex flex-col gap-2">
            {hasUnsavedChanges && (
              <p className="flex items-center gap-2 text-xs text-app-accent" role="status">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-app-accent" />
                <span className="min-w-0 break-words">Есть несохранённые изменения</span>
              </p>
            )}
            <div className="flex gap-2">
              <button
                className={hasUnsavedChanges ? COMPACT_UPDATE_BUTTON_CLASS : COMPACT_BUTTON_CLASS}
                onClick={handleUpdateBike}
                type="button"
              >
                Обновить
              </button>
              <button className={COMPACT_BUTTON_CLASS} onClick={handleRenameBike} type="button">
                Переименовать
              </button>
              <button className={COMPACT_DANGER_BUTTON_CLASS} onClick={handleDeleteBike} type="button">
                Удалить
              </button>
            </div>
          </div>
        )}
      </section>

      <CalculatorForm
        onChange={handleInputChange}
        onTireWidthUnitChange={handleTireWidthUnitChange}
        onSubmit={handleSubmit}
        tireWidthUnit={tireWidthUnit}
        value={input}
      >
        {result !== null && (
          <div className="scroll-mt-4" ref={resultRef}>
            <ResultDisplay
              input={input}
              onToggleUnit={handleToggleUnit}
              result={result}
              unit={unit}
            />
          </div>
        )}
      </CalculatorForm>

      <footer className="mt-auto flex justify-center pt-2">
        <button className={FEEDBACK_LINK_CLASS} onClick={handleOpenFeedback} type="button">
          Нашли баг или есть идея? Написать в бот
        </button>
      </footer>
    </main>
  )
}

export default App

