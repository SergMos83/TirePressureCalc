import { useEffect, useMemo, useRef, useState } from 'react'
import CalculatorForm from '@/components/CalculatorForm'
import QuickPresetsBar from '@/components/QuickPresetsBar'
import ResultDisplay from '@/components/ResultDisplay'
import { NativeSelect } from '@/components/form/controls'
import StickyResultBar from '@/components/result/StickyResultBar'
import { applyQuickPreset } from '@/core/quickPresets'
import { FEEDBACK_BOT_URL } from '@/core/appInfo'
import { calculateTirePressure } from '@/core/calculator'
import {
  DEFAULT_INPUT,
  DEFAULT_TIRE_WIDTH_UNIT,
  DEFAULT_USER_STORAGE,
  resolveMtbSuspension,
} from '@/core/defaults'
import { hasUnsavedPresetChanges, resolveProSettings } from '@/core/inputState'
import { useElementVisibility } from '@/hooks/useElementVisibility'
import { loadUserData, saveUserData } from '@/services/storage'
import {
  initTelegramWebApp,
  openTelegramLink,
  triggerHapticImpact,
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

/**
 * Single-screen prototype (Stage 1).
 *
 * Responsibilities: Telegram-safe bootstrap, user profile restore/persist via
 * `@/services/storage`, saved-bike presets bar, and the form → calculation →
 * result wiring. All domain math lives in `@/core/calculator`.
 */

// Colors come from the Telegram palette (`--tg-theme-*`, see `index.css`) with
// desktop fallbacks, so the app follows the client's light/dark theme.
const BUTTON_CLASS =
  'min-h-11 flex-1 rounded-xl border border-app-border bg-app-bg px-2 text-sm text-app-text active:opacity-80'
const COMPACT_BUTTON_CLASS =
  'min-h-9 flex-1 rounded-lg border border-app-border bg-app-bg px-2 text-xs text-app-text active:opacity-80'
/** "Обновить" gets the accent fill while the form differs from the preset. */
const COMPACT_UPDATE_BUTTON_CLASS =
  'min-h-9 flex-1 rounded-lg border border-app-accent bg-app-accent px-2 text-xs font-semibold text-app-accent-text active:opacity-80'
const COMPACT_DANGER_BUTTON_CLASS =
  'min-h-9 flex-1 rounded-lg border border-app-danger/50 bg-app-bg px-2 text-xs text-app-danger active:opacity-80'
/** Footer feedback link: quiet by design, so it never competes with the form CTA. */
const FEEDBACK_LINK_CLASS =
  'rounded px-2 py-1 text-xs text-app-muted underline underline-offset-2 active:opacity-70'

function App() {
  const [userData, setUserData] = useState<UserStorageSchema>(DEFAULT_USER_STORAGE)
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

  // Telegram SDK must be initialized outside of the render phase.
  useEffect(() => {
    initTelegramWebApp()
  }, [])

  // Restore the saved profile once; a desktop browser simply gets the defaults.
  useEffect(() => {
    let isActive = true
    void loadUserData()
      .then((storedData) => {
        if (!isActive) {
          return
        }
        setUserData(storedData)
        setInput(createInputFromUserData(storedData))
      })
      .catch(() => undefined)
    return () => {
      isActive = false
    }
  }, [])

  const unit: PressureUnit = userData.preferredUnit
  const tireWidthUnit: TireWidthUnit = userData.preferredTireWidthUnit ?? DEFAULT_TIRE_WIDTH_UNIT

  const selectedBikeId = userData.lastSelectedBikeId
  const selectedBike = userData.savedBikes.find((bike) => bike.id === selectedBikeId) ?? null
  // Editing the form after selecting a preset means its stored copy is stale.
  const hasUnsavedChanges = hasUnsavedPresetChanges(input, selectedBike)

  const persistUserData = (next: UserStorageSchema) => {
    setUserData(next)
    void saveUserData(next)
  }

  const handleInputChange = (next: CalculationInput) => {
    setInput(next)
  }

  /**
   * The result is already live, so the CTA only brings the card into view. The
   * card is long, hence `block: 'start'`: the tap always gives visible feedback,
   * even when the card is already partially on screen.
   */
  const scrollToResult = () => {
    requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  /**
   * Primary CTA. The numbers are recalculated on every edit, so the tap is a
   * navigation action: a light impact confirms it and the result card scrolls
   * into view for users who look for a "calculate" button.
   */
  const handleSubmit = () => {
    triggerHapticImpact('light')
    // Persists riderWeightKg along with the unchanged preferredUnit and lastSelectedBikeId.
    persistUserData({ ...userData, riderWeightKg: input.riderWeightKg })
    scrollToResult()
  }

  /** Sticky mini-bar tap: the same jump the submit button performs. */
  const handleStickyResultTap = () => {
    triggerHapticSelection()
    scrollToResult()
  }

  const handleToggleUnit = () => {
    const nextUnit: PressureUnit = unit === 'bar' ? 'psi' : 'bar'
    triggerHapticSelection()
    persistUserData({ ...userData, preferredUnit: nextUnit })
  }

  /** Display-only preference: the stored tire width in mm is left untouched. */
  const handleTireWidthUnitChange = (nextUnit: TireWidthUnit) => {
    if (nextUnit === tireWidthUnit) {
      return
    }
    persistUserData({ ...userData, preferredTireWidthUnit: nextUnit })
  }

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
    const enteredName = window.prompt('Название байка', suggestBikeName(userData.savedBikes))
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
    const enteredName = window.prompt('Название байка', selectedBike.name)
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
    if (!window.confirm(`Удалить байк «${selectedBike.name}»?`)) {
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
        <h1 className="text-2xl font-bold tracking-tight text-balance">Давление в покрышках</h1>
        <p className="text-sm text-app-muted">Расчёт по весу и покрышке — точная настройка в Pro</p>
      </header>

      <QuickPresetsBar
        input={input}
        onApply={(preset) => handleInputChange(applyQuickPreset(input, preset))}
      />

      <section
        aria-label="Мои байки"
        className="flex flex-col gap-2 rounded-2xl border border-app-border bg-app-surface p-3"
      >
        <NativeSelect
          ariaLabel="Сохранённый байк"
          onChange={handleSelectBike}
          value={selectedBikeId ?? ''}
        >
          <option value="">Новый / Текущий расчет</option>
          {userData.savedBikes.map((bike) => (
            <option key={bike.id} value={bike.id}>
              {bike.name}
            </option>
          ))}
        </NativeSelect>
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
        <div className="scroll-mt-4" ref={resultRef}>
          <ResultDisplay
            cardRef={resultCardRef}
            input={input}
            onToggleUnit={handleToggleUnit}
            result={result}
            unit={unit}
          />
        </div>
      </CalculatorForm>

      {!isResultCardVisible && (
        <StickyResultBar onTap={handleStickyResultTap} result={result} unit={unit} />
      )}

      <footer className="mt-auto flex justify-center pt-2">
        <button className={FEEDBACK_LINK_CLASS} onClick={handleOpenFeedback} type="button">
          Нашли баг или есть идея? Написать в бот
        </button>
      </footer>
    </main>
  )
}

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

function suggestBikeName(savedBikes: readonly BikeProfile[]): string {
  return savedBikes.length === 0 ? 'Мой байк' : `Байк ${savedBikes.length + 1}`
}

export default App

