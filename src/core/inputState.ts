import {
  DEFAULT_PRO_SETTINGS,
  TEMPERATURE_INPUT_MAX_C,
  TEMPERATURE_INPUT_MIN_C,
  getDefaultLuggageDistribution,
  getDefaultWheelSpec,
  normalizeLuggageDistribution,
} from '@/core/defaults'
import type {
  BikeProfile,
  BikeType,
  CalculationInput,
  LuggageDistribution,
  ProSettings,
  RidingGoal,
  WheelSpec,
} from '@/types/calculator'

/**
 * Pure form-state transitions shared by the calculator screen.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no Telegram SDK. The UI
 * only calls these helpers, so mode switches, discipline changes and wheel
 * mirroring stay deterministic and unit-testable.
 */

/**
 * Basic mode edits a single wheel setup, so the rear wheel follows the front
 * one (both specs are the same object shape and are copied value-by-value,
 * including `rimMaterial` and the Pro-mode rim/casing fields).
 */
export function syncRearWheelToFront(input: CalculationInput): CalculationInput {
  return {
    ...input,
    bike: { ...input.bike, rearWheel: { ...input.bike.frontWheel } },
  }
}

/**
 * Switches between `Базовый` and `Pro`.
 *
 * Leaving Pro mode aligns the rear wheel with the front one (rim material
 * included) and resets the Pro-only overrides to their neutral values
 * (`balance` goal, `20 °C` / `20 °C`), so Basic mode can never calculate with a
 * hidden comfort or temperature setting the user no longer sees.
 */
export function applyModeSwitch(input: CalculationInput, isProMode: boolean): CalculationInput {
  if (isProMode) {
    return { ...input, isProMode: true }
  }

  return {
    ...syncRearWheelToFront(input),
    isProMode: false,
    ridingGoal: DEFAULT_PRO_SETTINGS.ridingGoal,
    inflationTempC: DEFAULT_PRO_SETTINGS.inflationTempC,
    ridingTempC: DEFAULT_PRO_SETTINGS.ridingTempC,
  }
}

/**
 * Applies a discipline change: both wheels receive the fresh preset of that
 * bike type (`@/core/defaults`), so picking a fat bike immediately yields
 * 100 mm tires on 80 mm rims and a road bike 28 mm on 19 mm. The luggage
 * distribution follows the discipline too (rear rack for touring, front cargo
 * for a cargo bike, bikepacking elsewhere).
 */
export function applyBikeType(input: CalculationInput, bikeType: BikeType): CalculationInput {
  const wheel = getDefaultWheelSpec(bikeType)

  return {
    ...input,
    luggageDistribution: getDefaultLuggageDistribution(bikeType),
    bike: {
      ...input.bike,
      bikeType,
      frontWheel: { ...wheel },
      rearWheel: { ...wheel },
    },
  }
}

/**
 * Reads the Pro-mode settings of any source (form input or stored preset),
 * filling gaps with the neutral defaults and clamping the temperatures to the
 * stepper window so the UI never shows an unreachable value.
 *
 * The three-position goal is normalized too: presets stored before it existed
 * (or carrying an unknown value) fall back to `'balance'`.
 */
export function resolveProSettings(source: Partial<ProSettings>): ProSettings {
  return {
    isProMode: source.isProMode === true,
    ridingGoal: resolveRidingGoal(source.ridingGoal),
    inflationTempC: resolveTemperatureC(
      source.inflationTempC,
      DEFAULT_PRO_SETTINGS.inflationTempC,
    ),
    ridingTempC: resolveTemperatureC(source.ridingTempC, DEFAULT_PRO_SETTINGS.ridingTempC),
  }
}

/** Missing, legacy or malformed goals fall back to the neutral `balance`. */
function resolveRidingGoal(ridingGoal: RidingGoal | undefined): RidingGoal {
  return ridingGoal === 'comfort' || ridingGoal === 'speed' || ridingGoal === 'balance'
    ? ridingGoal
    : DEFAULT_PRO_SETTINGS.ridingGoal
}

/** Missing or malformed temperatures fall back; valid ones are clamped to the UI window. */
function resolveTemperatureC(temperatureC: number | undefined, fallbackC: number): number {
  if (temperatureC === undefined || !Number.isFinite(temperatureC)) {
    return fallbackC
  }
  return Math.min(TEMPERATURE_INPUT_MAX_C, Math.max(TEMPERATURE_INPUT_MIN_C, temperatureC))
}

/**
 * Tells whether the form drifted away from the selected preset, so the screen
 * can nudge the user to press "Обновить".
 *
 * Compares exactly the parameters a preset stores (discipline, weights, surface,
 * luggage distribution, mode, riding goal, temperatures and both wheel specs).
 * Optional fields are resolved first, so a preset saved before those fields
 * existed is compared against the neutral defaults instead of looking
 * "modified".
 *
 * @returns `false` when no preset is selected — there is nothing to keep in sync.
 */
export function hasUnsavedPresetChanges(
  input: CalculationInput,
  activeBike: BikeProfile | null,
): boolean {
  if (activeBike === null) {
    return false
  }

  const inputPro = resolveProSettings(input)
  const presetPro = resolveProSettings(activeBike)

  return (
    input.bike.bikeType !== activeBike.bikeType ||
    input.surface !== activeBike.surface ||
    resolveLuggageDistribution(input.luggageDistribution, input.bike.bikeType) !==
      resolveLuggageDistribution(activeBike.luggageDistribution, activeBike.bikeType) ||
    !isSameValue(input.riderWeightKg, activeBike.riderWeightKg) ||
    !isSameValue(input.gearWeightKg, activeBike.gearWeightKg) ||
    !isSameValue(input.bike.bikeWeightKg, activeBike.bikeWeightKg) ||
    inputPro.isProMode !== presetPro.isProMode ||
    inputPro.ridingGoal !== presetPro.ridingGoal ||
    !isSameValue(inputPro.inflationTempC, presetPro.inflationTempC) ||
    !isSameValue(inputPro.ridingTempC, presetPro.ridingTempC) ||
    !isSameWheel(input.bike.frontWheel, activeBike.frontWheel) ||
    !isSameWheel(input.bike.rearWheel, activeBike.rearWheel)
  )
}

/**
 * Effective luggage position: a preset saved before the field existed falls back
 * to the discipline default, so it is compared against that value instead of
 * looking "modified".
 */
function resolveLuggageDistribution(
  luggageDistribution: LuggageDistribution | undefined,
  bikeType: BikeType,
): LuggageDistribution {
  return (
    normalizeLuggageDistribution(luggageDistribution) ?? getDefaultLuggageDistribution(bikeType)
  )
}

/** Compares two wheel specs field by field (numbers with a 1 mm/1000 tolerance). */
function isSameWheel(current: WheelSpec, preset: WheelSpec): boolean {
  return (
    current.diameter === preset.diameter &&
    current.tubeType === preset.tubeType &&
    current.rimType === preset.rimType &&
    current.rimMaterial === preset.rimMaterial &&
    current.casingType === preset.casingType &&
    isSameValue(current.tireWidthMm, preset.tireWidthMm) &&
    isSameValue(current.rimInnerWidthMm, preset.rimInnerWidthMm)
  )
}

/**
 * Numeric equality that ignores floating-point noise: stored values are rounded
 * to 1 decimal, while the form may hold e.g. `29.200000000000003` after a unit
 * conversion.
 */
function isSameValue(current: number, preset: number): boolean {
  return Number.isFinite(current) && Number.isFinite(preset)
    ? Math.abs(current - preset) < 0.001
    : current === preset
}

