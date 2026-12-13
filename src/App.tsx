import { useEffect, useMemo, useRef, useState } from 'react'
import CalculatorForm from '@/components/CalculatorForm'
import QuickPresetsBar from '@/components/QuickPresetsBar'
import ResultDisplay from '@/components/ResultDisplay'
import { NativeSelect } from '@/components/form/controls'
import StickyResultBar from '@/components/result/StickyResultBar'
import { applyQuickPreset } from '@/core/quickPresets'
import { FEEDBACK_BOT_URL } from '@/core/appInfo'
import { createDefaultInput } from '@/core/bikeProfile'
import { calculateTirePressure } from '@/core/calculator'
<<<<<<< HEAD
import { DEFAULT_TIRE_WIDTH_UNIT } from '@/core/defaults'
import { applyQuickPreset, type QuickPreset } from '@/core/quickPresets'
import { useSavedBikes } from '@/hooks/useSavedBikes'
import { initTelegramWebApp, openTelegramLink, triggerHapticNotification } from '@/telegram/webApp'
import type { CalculationInput, PressureResult, PressureUnit, TireWidthUnit } from '@/types/calculator'
import { trackPressureEvent } from '@/utils/telemetry'
=======
import {
  DEFAULT_INPUT,
  DEFAULT_TIRE_WIDTH_UNIT,
  DEFAULT_USER_STORAGE,
  resolveMtbSuspension,
} from '@/core/defaults'
import { hasUnsavedPresetChanges, resolveProSettings } from '@/core/inputState'
import {
  LOCALE_OPTIONS,
  getDefaultPressureUnitForLocale,
  getTranslations,
  isLocale,
  resolveLocale,
  type Locale,
  type TranslationDict,
} from '@/core/i18n'
import { useElementVisibility } from '@/hooks/useElementVisibility'
import { loadUserData, saveUserData } from '@/services/storage'
import {
  getTelegramUserLanguageCode,
  initTelegramWebApp,
  openTelegramLink,
  triggerHapticNotification,
  triggerHapticSelection,
} from '@/telegram/webApp'
import type {
  BikeProfile,
  BikeSetup,
  CalculationInput,
  PressureResult,
  PressureUnit,
  TireWidthUnit,
  UserStorageSchema,
} from '@/types/calculator'
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2

/**
 * Single-screen prototype (Stage 1).
 *
 * Responsibilities: Telegram-safe bootstrap, user profile restore/persist via
 * `@/hooks/useSavedBikes`, the quick-discipline strip, and the form →
 * calculation → result wiring. All domain math lives in `@/core/calculator`.
 */

// Colors come from the Telegram palette (`--tg-theme-*`, see `index.css`) with
// desktop fallbacks, so the app follows the client's light/dark theme.
const BUTTON_CLASS =
  'min-h-11 flex-1 rounded-xl border border-app-border bg-app-bg px-2 text-sm leading-tight text-app-text active:opacity-80'
const COMPACT_BUTTON_CLASS =
  'min-h-9 flex-1 rounded-lg border border-app-border bg-app-bg px-2 text-xs leading-tight text-app-text active:opacity-80'
/** "Обновить" gets the accent fill while the form differs from the preset. */
const COMPACT_UPDATE_BUTTON_CLASS =
  'min-h-9 flex-1 rounded-lg border border-app-accent bg-app-accent px-2 text-xs leading-tight font-semibold text-app-accent-text active:opacity-80'
const COMPACT_DANGER_BUTTON_CLASS =
  'min-h-9 flex-1 rounded-lg border border-app-danger/50 bg-app-bg px-2 text-xs leading-tight text-app-danger active:opacity-80'
/** Footer feedback link: quiet by design, so it never competes with the form CTA. */
const FEEDBACK_LINK_CLASS =
  'rounded px-2 py-1 text-xs text-app-muted underline underline-offset-2 active:opacity-70'

function App() {
  const [input, setInput] = useState<CalculationInput>(() => createDefaultInput())
  // The result is derived, never stored: every weight / width / preset edit
  // recomputes the pressures, so the hero card and the sticky mini-bar always
  // show the numbers of the setup currently on screen.
  const result = useMemo<PressureResult>(() => calculateTirePressure(input), [input])
  // The result is rendered above the submit button, so it can be scrolled into view.
  const resultRef = useRef<HTMLDivElement | null>(null)
  // The hero card itself: while it is on screen the sticky mini-bar stays hidden.
  const resultCardRef = useRef<HTMLDivElement | null>(null)
  const isResultCardVisible = useElementVisibility(resultCardRef)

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

  // Until the profile arrives the Telegram language decides; afterwards the
  // saved (or manually picked) locale is the single source of truth.
  const locale: Locale = userData.locale ?? resolveLocale(getTelegramUserLanguageCode())
  const t = getTranslations(locale)

  // Screen readers and the browser spell checker follow the active language.
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const unit: PressureUnit = userData.preferredUnit ?? getDefaultPressureUnitForLocale(locale)
  const tireWidthUnit: TireWidthUnit = userData.preferredTireWidthUnit ?? DEFAULT_TIRE_WIDTH_UNIT

<<<<<<< HEAD
  const handleSubmit = () => {
    setResult(calculateTirePressure(input))
    // Tactile confirmation that the result on screen is fresh.
    triggerHapticNotification('success')
    // Persists riderWeightKg along with the unchanged preferredUnit and lastSelectedBikeId.
    persistUserData({ ...userData, riderWeightKg: input.riderWeightKg })
    // The result sits above the button: bring it into view once the commit has painted.
=======
  const selectedBikeId = userData.lastSelectedBikeId
  const selectedBike = userData.savedBikes.find((bike) => bike.id === selectedBikeId) ?? null
  // Editing the form after selecting a preset means its stored copy is stale.
  const hasUnsavedChanges = hasUnsavedPresetChanges(input, selectedBike)

  const persistUserData = (next: UserStorageSchema) => {
    setUserData(next)
    void saveUserData(next)
  }

  /**
   * Every edit recalculates the result at once (no submit step), so the rider
   * weight is persisted here instead of on a "Рассчитать" tap.
   */
  const handleInputChange = (next: CalculationInput) => {
    setInput(next)
    if (next.riderWeightKg !== input.riderWeightKg) {
      persistUserData({ ...userData, riderWeightKg: next.riderWeightKg })
    }
  }

  /**
   * The result is already live; this only brings the card into view. The card is
   * long, hence `block: 'start'`: the jump always gives visible feedback.
   */
  const scrollToResult = () => {
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
    requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  /** Sticky mini-bar tap: the numbers stay one tap away deep inside the form. */
  const handleStickyResultTap = () => {
    triggerHapticSelection()
    scrollToResult()
  }

  const handleToggleUnit = () => {
    const nextUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'
    triggerHapticSelection()
    persistUserData({ ...userData, preferredUnit: nextUnit })
  }

  /**
   * Manual language switch: persisted like every other preference, so the mini
   * app keeps it on the next launch (and across devices in Telegram).
   */
  const handleLocaleChange = (nextLocale: Locale) => {
    if (nextLocale === locale) {
      return
    }
    triggerHapticSelection()
    persistUserData({ ...userData, locale: nextLocale })
  }

  /** Display-only preference: the stored tire width in mm is left untouched. */
  const handleTireWidthUnitChange = (nextUnit: TireWidthUnit) => {
    if (nextUnit === tireWidthUnit) {
      return
    }
    persistUserData({ ...userData, preferredTireWidthUnit: nextUnit })
  }

<<<<<<< HEAD
  /** Quick discipline preset: applies the setup and reports the funnel step. */
  const handleApplyQuickPreset = (preset: QuickPreset) => {
    handleInputChange(applyQuickPreset(input, preset))
    trackPressureEvent('preset_select', { preset_id: preset.id, bike_type: preset.bikeType })
=======
  const handleSelectBike = (selectedId: string) => {
    if (selectedId === '') {
      setInput(createDefaultInput(input.riderWeightKg))
      persistUserData({ ...userData, lastSelectedBikeId: null })
      return
    }

    const bike = userData.savedBikes.find((candidate) => candidate.id === selectedId)
    if (bike === undefined) {
      return
    }
    // A preset stores the complete form state, so selecting it restores everything.
    setInput(createInputFromBike(bike))
    persistUserData({ ...userData, lastSelectedBikeId: bike.id })
  }

  const handleSaveNewBike = () => {
    const enteredName = window.prompt(t.bikeNamePrompt, suggestBikeName(userData.savedBikes, t))
    if (enteredName === null) {
      return
    }
    const name = enteredName.trim()
    if (name === '') {
      return
    }

    const bike = createBikeProfile(name, input)
    persistUserData({
      ...userData,
      savedBikes: [...userData.savedBikes, bike],
      lastSelectedBikeId: bike.id,
    })
    // The preset is now persisted (cloud storage in Telegram) — confirm it tactilely.
    triggerHapticNotification('success')
  }

  /** Overwrites the selected preset with the current form state. */
  const handleUpdateBike = () => {
    if (selectedBike === null) {
      return
    }
    persistUserData({
      ...userData,
      savedBikes: userData.savedBikes.map((bike) =>
        bike.id === selectedBike.id ? applyInputToBike(bike, input) : bike,
      ),
    })
    // The preset is now persisted again — same confirmation as saving a new one.
    triggerHapticNotification('success')
  }

  const handleRenameBike = () => {
    if (selectedBike === null) {
      return
    }
    const enteredName = window.prompt(t.bikeNamePrompt, selectedBike.name)
    if (enteredName === null) {
      return
    }
    const name = enteredName.trim()
    if (name === '') {
      return
    }
    persistUserData({
      ...userData,
      savedBikes: userData.savedBikes.map((bike) =>
        bike.id === selectedBike.id ? { ...bike, name } : bike,
      ),
    })
  }

  const handleDeleteBike = () => {
    if (selectedBike === null) {
      return
    }
    if (!window.confirm(t.deleteConfirm(selectedBike.name))) {
      return
    }
    persistUserData({
      ...userData,
      savedBikes: userData.savedBikes.filter((bike) => bike.id !== selectedBike.id),
      lastSelectedBikeId: null,
    })
  }

  const handleReset = () => {
    setInput(createDefaultInput())
    persistUserData({
      ...userData,
      riderWeightKg: DEFAULT_INPUT.riderWeightKg,
      lastSelectedBikeId: null,
    })
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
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
      <header className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-balance">{t.appTitle}</h1>
          <p className="text-sm text-app-muted">{t.appSubtitle}</p>
        </div>
        {/* Compact language switcher: the native picker keeps 9 locales off the header width. */}
        <select
          aria-label={t.languageLabel}
          className="h-9 shrink-0 rounded-lg border border-app-border bg-app-surface px-1.5 text-xs leading-tight font-medium text-app-text outline-none focus:border-app-accent"
          onChange={(event) => {
            if (isLocale(event.target.value)) {
              handleLocaleChange(event.target.value)
            }
          }}
          value={locale}
        >
          {LOCALE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </header>

<<<<<<< HEAD
      <QuickPresetsBar input={input} onApply={handleApplyQuickPreset} />

      <section className="flex flex-col gap-2">
        <select
          className={CONTROL_CLASS}
          onChange={(event) => handleSelectBike(event.target.value)}
          value={userData.lastSelectedBikeId ?? ''}
=======
      <QuickPresetsBar
        input={input}
        locale={locale}
        onApply={(preset) => handleInputChange(applyQuickPreset(input, preset))}
      />

      <section
        aria-label={t.myBikes}
        className="flex flex-col gap-2 rounded-2xl border border-app-border bg-app-surface p-3"
      >
        <NativeSelect
          ariaLabel={t.savedBikeLabel}
          onChange={handleSelectBike}
          value={selectedBikeId ?? ''}
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
        >
          <option value="">{t.newCalculation}</option>
          {userData.savedBikes.map((bike) => (
            <option key={bike.id} value={bike.id}>
              {bike.name}
            </option>
          ))}
        </NativeSelect>
        <div className="flex gap-2">
          <button className={BUTTON_CLASS} onClick={handleSaveNewBike} type="button">
            {t.saveNew}
          </button>
          <button className={BUTTON_CLASS} onClick={handleReset} type="button">
            {t.reset}
          </button>
        </div>
        {selectedBike !== null && (
          <div className="flex flex-col gap-2">
            {hasUnsavedChanges && (
              <p className="flex items-center gap-2 text-xs text-app-accent" role="status">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-app-accent" />
                <span className="min-w-0 break-words">{t.unsavedChanges}</span>
              </p>
            )}
            <div className="flex gap-2">
              <button
                className={hasUnsavedChanges ? COMPACT_UPDATE_BUTTON_CLASS : COMPACT_BUTTON_CLASS}
                onClick={handleUpdateBike}
                type="button"
              >
                {t.update}
              </button>
              <button className={COMPACT_BUTTON_CLASS} onClick={handleRenameBike} type="button">
                {t.rename}
              </button>
              <button className={COMPACT_DANGER_BUTTON_CLASS} onClick={handleDeleteBike} type="button">
                {t.delete}
              </button>
            </div>
          </div>
        )}
      </section>

      <CalculatorForm
        locale={locale}
        onChange={handleInputChange}
        onTireWidthUnitChange={handleTireWidthUnitChange}
        tireWidthUnit={tireWidthUnit}
        value={input}
      >
        <div className="scroll-mt-4" ref={resultRef}>
          <ResultDisplay
            cardRef={resultCardRef}
            input={input}
            locale={locale}
            onToggleUnit={handleToggleUnit}
            result={result}
            tireWidthUnit={tireWidthUnit}
            unit={unit}
          />
        </div>
      </CalculatorForm>

      {!isResultCardVisible && (
        <StickyResultBar locale={locale} onTap={handleStickyResultTap} result={result} unit={unit} />
      )}

      <footer className="mt-auto flex justify-center pt-2">
        <button className={FEEDBACK_LINK_CLASS} onClick={handleOpenFeedback} type="button">
          {t.feedbackLink}
        </button>
      </footer>
    </main>
  )
}

<<<<<<< HEAD
=======
/** Fresh copy of the default preset, so shared constants are never mutated. */
function createDefaultInput(riderWeightKg: number = DEFAULT_INPUT.riderWeightKg): CalculationInput {
  return {
    ...DEFAULT_INPUT,
    riderWeightKg,
    bike: {
      ...DEFAULT_INPUT.bike,
      frontWheel: { ...DEFAULT_INPUT.bike.frontWheel },
      rearWheel: { ...DEFAULT_INPUT.bike.rearWheel },
    },
  }
}

/** Restores the full preset when the last selected bike still exists. */
function createInputFromUserData(data: UserStorageSchema): CalculationInput {
  const selectedBike = data.savedBikes.find((bike) => bike.id === data.lastSelectedBikeId)
  return selectedBike === undefined
    ? createDefaultInput(data.riderWeightKg)
    : createInputFromBike(selectedBike)
}

/** A preset stores the whole form state, so selecting it restores every field. */
function createInputFromBike(bike: BikeProfile): CalculationInput {
  const proSettings = resolveProSettings(bike)
  return {
    riderWeightKg: bike.riderWeightKg,
    gearWeightKg: bike.gearWeightKg,
    surface: bike.surface,
    // The cargo-position selector is a Pro control, so a Basic-mode preset
    // calculates with the discipline default instead of a hidden choice.
    luggageDistribution: proSettings.isProMode ? bike.luggageDistribution : undefined,
    ...proSettings,
    mtbSuspension: resolveMtbSuspension(bike.bikeType, bike.mtbSuspension) ?? undefined,
    bike: toBikeSetup(bike),
  }
}

function createBikeProfile(name: string, input: CalculationInput): BikeProfile {
  return {
    id: createBikeId(),
    name,
    ...toBikeSetup(input.bike),
    ...toRideContext(input),
    ...resolveProSettings(input),
    mtbSuspension: resolveMtbSuspension(input.bike.bikeType, input.mtbSuspension) ?? undefined,
  }
}

/** Overwrites specs and ride context of an existing preset, keeping its identity. */
function applyInputToBike(bike: BikeProfile, input: CalculationInput): BikeProfile {
  return {
    ...bike,
    ...toBikeSetup(input.bike),
    ...toRideContext(input),
    ...resolveProSettings(input),
    mtbSuspension: resolveMtbSuspension(input.bike.bikeType, input.mtbSuspension) ?? undefined,
  }
}

/** The four calculation-relevant bike fields (identity and ride context excluded). */
function toBikeSetup(bike: BikeSetup): BikeSetup {
  return {
    bikeType: bike.bikeType,
    bikeWeightKg: bike.bikeWeightKg,
    frontWheel: { ...bike.frontWheel },
    rearWheel: { ...bike.rearWheel },
  }
}

/** Rider, gear, surface and luggage position — the non-bike half of the input. */
function toRideContext(
  input: CalculationInput,
): Pick<
  CalculationInput,
  'riderWeightKg' | 'gearWeightKg' | 'surface' | 'luggageDistribution'
> {
  return {
    riderWeightKg: input.riderWeightKg,
    gearWeightKg: input.gearWeightKg,
    surface: input.surface,
    luggageDistribution: input.luggageDistribution,
  }
}

function createBikeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `bike-${Date.now().toString(36)}`
}

function suggestBikeName(savedBikes: readonly BikeProfile[], t: TranslationDict): string {
  return savedBikes.length === 0 ? t.defaultBikeName : t.suggestedBikeName(savedBikes.length + 1)
}

>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
export default App

