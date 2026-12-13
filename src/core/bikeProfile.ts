import { DEFAULT_INPUT, resolveMtbSuspension } from '@/core/defaults'
import { resolveProSettings } from '@/core/inputState'
import type {
  BikeProfile,
  BikeSetup,
  CalculationInput,
  UserStorageSchema,
} from '@/types/calculator'

/**
 * Pure conversions between the form state and the saved bike presets.
 *
 * Extracted from `App.tsx` to keep the screen small (see `.clinerules` §3): no
 * React, no DOM — a preset stores exactly the fields the form shows, so saving
 * and restoring it is loss-free.
 */

/** Fresh copy of the default preset, so shared constants are never mutated. */
export function createDefaultInput(
  riderWeightKg: number = DEFAULT_INPUT.riderWeightKg,
): CalculationInput {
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
export function createInputFromUserData(data: UserStorageSchema): CalculationInput {
  const selectedBike = data.savedBikes.find((bike) => bike.id === data.lastSelectedBikeId)
  return selectedBike === undefined
    ? createDefaultInput(data.riderWeightKg)
    : createInputFromBike(selectedBike)
}

/** A preset stores the whole form state, so selecting it restores every field. */
export function createInputFromBike(bike: BikeProfile): CalculationInput {
  return {
    riderWeightKg: bike.riderWeightKg,
    gearWeightKg: bike.gearWeightKg,
    surface: bike.surface,
    luggageDistribution: bike.luggageDistribution,
    ...resolveProSettings(bike),
    mtbSuspension: resolveMtbSuspension(bike.bikeType, bike.mtbSuspension) ?? undefined,
    bike: toBikeSetup(bike),
  }
}

/** Snapshot of the current form as a named, identifiable preset. */
export function createBikeProfile(
  name: string,
  input: CalculationInput,
  id: string,
): BikeProfile {
  return {
    id,
    name,
    ...toBikeSetup(input.bike),
    ...toRideContext(input),
    ...resolveProSettings(input),
    mtbSuspension: resolveMtbSuspension(input.bike.bikeType, input.mtbSuspension) ?? undefined,
  }
}

/** Overwrites specs and ride context of an existing preset, keeping its identity. */
export function applyInputToBike(bike: BikeProfile, input: CalculationInput): BikeProfile {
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
): Pick<CalculationInput, 'riderWeightKg' | 'gearWeightKg' | 'surface' | 'luggageDistribution'> {
  return {
    riderWeightKg: input.riderWeightKg,
    gearWeightKg: input.gearWeightKg,
    surface: input.surface,
    luggageDistribution: input.luggageDistribution,
  }
}

/** Prefilled name of the next preset (`Мой байк`, then `Байк 2`, `Байк 3`…). */
export function suggestBikeName(savedBikes: readonly BikeProfile[]): string {
  return savedBikes.length === 0 ? 'Мой байк' : `Байк ${savedBikes.length + 1}`
}
