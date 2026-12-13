import { useEffect, useRef, useState } from 'react'
import {
  applyInputToBike,
  createBikeProfile,
  createDefaultInput,
  createInputFromBike,
  createInputFromUserData,
  suggestBikeName,
} from '@/core/bikeProfile'
import { DEFAULT_INPUT, DEFAULT_USER_STORAGE } from '@/core/defaults'
import { hasUnsavedPresetChanges } from '@/core/inputState'
import { loadUserData, saveUserData } from '@/services/storage'
import { triggerHapticNotification } from '@/telegram/webApp'
import type { BikeProfile, CalculationInput, UserStorageSchema } from '@/types/calculator'

/**
 * Saved-bike presets of the calculator screen.
 *
 * Owns the persisted profile (Telegram CloudStorage / localStorage), exposes the
 * preset operations and keeps the form in sync with the selected preset. Every
 * operation is fire-and-forget for persistence: a storage failure never blocks
 * the UI.
 */

export interface UseSavedBikesOptions {
  /** Current form state, read when snapshotting a preset. */
  readonly input: CalculationInput
  /** Applies a preset/reset to the form and drops the stale result. */
  readonly onApplyInput: (next: CalculationInput) => void
}

export interface SavedBikesState {
  readonly userData: UserStorageSchema
  readonly selectedBike: BikeProfile | null
  readonly hasUnsavedChanges: boolean
  readonly persistUserData: (next: UserStorageSchema) => void
  readonly handleSelectBike: (selectedId: string) => void
  readonly handleSaveNewBike: () => void
  readonly handleUpdateBike: () => void
  readonly handleRenameBike: () => void
  readonly handleDeleteBike: () => void
  readonly handleReset: () => void
}

function createBikeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `bike-${Date.now().toString(36)}`
}

export function useSavedBikes({ input, onApplyInput }: UseSavedBikesOptions): SavedBikesState {
  const [userData, setUserData] = useState<UserStorageSchema>(DEFAULT_USER_STORAGE)
  // The restore effect runs once, so it must not re-subscribe to a new callback.
  const applyInputRef = useRef(onApplyInput)
  useEffect(() => {
    applyInputRef.current = onApplyInput
  }, [onApplyInput])

  // Restore the saved profile once; a desktop browser simply gets the defaults.
  useEffect(() => {
    let isActive = true
    void loadUserData()
      .then((storedData) => {
        if (!isActive) {
          return
        }
        setUserData(storedData)
        applyInputRef.current(createInputFromUserData(storedData))
      })
      .catch(() => undefined)
    return () => {
      isActive = false
    }
  }, [])

  const selectedBike =
    userData.savedBikes.find((bike) => bike.id === userData.lastSelectedBikeId) ?? null
  // Editing the form after selecting a preset means its stored copy is stale.
  const hasUnsavedChanges = hasUnsavedPresetChanges(input, selectedBike)

  const persistUserData = (next: UserStorageSchema) => {
    setUserData(next)
    void saveUserData(next)
  }

  const handleSelectBike = (selectedId: string) => {
    if (selectedId === '') {
      onApplyInput(createDefaultInput(input.riderWeightKg))
      persistUserData({ ...userData, lastSelectedBikeId: null })
      return
    }

    const bike = userData.savedBikes.find((candidate) => candidate.id === selectedId)
    if (bike === undefined) {
      return
    }
    // A preset stores the complete form state, so selecting it restores everything.
    onApplyInput(createInputFromBike(bike))
    persistUserData({ ...userData, lastSelectedBikeId: bike.id })
  }

  const handleSaveNewBike = () => {
    const enteredName = globalThis.prompt('Название байка', suggestBikeName(userData.savedBikes))
    if (enteredName === null) {
      return
    }
    const name = enteredName.trim()
    if (name === '') {
      return
    }

    const bike = createBikeProfile(name, input, createBikeId())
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
    const enteredName = globalThis.prompt('Название байка', selectedBike.name)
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
    if (!globalThis.confirm(`Удалить байк «${selectedBike.name}»?`)) {
      return
    }
    persistUserData({
      ...userData,
      savedBikes: userData.savedBikes.filter((bike) => bike.id !== selectedBike.id),
      lastSelectedBikeId: null,
    })
  }

  const handleReset = () => {
    onApplyInput(createDefaultInput())
    persistUserData({
      ...userData,
      riderWeightKg: DEFAULT_INPUT.riderWeightKg,
      lastSelectedBikeId: null,
    })
  }

  return {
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
  }
}
