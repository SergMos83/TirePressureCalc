import {
  DEFAULT_ESTIMATE_RIM_INFLATION,
  DEFAULT_PRO_SETTINGS,
  TEMPERATURE_INPUT_MAX_C,
  TEMPERATURE_INPUT_MIN_C,
  getDefaultLuggageDistribution,
  getDefaultMtbSuspension,
  getDefaultSurfaceType,
  getDefaultWheelSpec,
  getTireWidthForWheelDiameter,
  normalizeLuggageDistribution,
  normalizeMtbSuspension,
  normalizeSurface,
  resolveMtbSuspension,
  resolveSurfaceType,
} from '@/core/defaults'
import type {
  BikeProfile,
  BikeType,
  CalculationInput,
  LuggageDistribution,
  MtbSuspension,
  ProSettings,
  RidePriority,
  SurfaceType,
  WheelDiameter,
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
 * (`balance` priority, `20 °C` / `20 °C`, discipline frame type), so Basic mode
 * can never calculate with a hidden comfort, speed, temperature or hardtail
 * setting the user no longer sees.
 */
export function applyModeSwitch(input: CalculationInput, isProMode: boolean): CalculationInput {
  if (isProMode) {
    return { ...input, isProMode: true }
  }

  return {
    ...syncRearWheelToFront(input),
    isProMode: false,
    ridePriority: DEFAULT_PRO_SETTINGS.ridePriority,
    inflationTempC: DEFAULT_PRO_SETTINGS.inflationTempC,
    ridingTempC: DEFAULT_PRO_SETTINGS.ridingTempC,
    // The rim-inflation toggle is a Pro control too (see `resolveProSettings`).
    estimateRimInflation: DEFAULT_ESTIMATE_RIM_INFLATION,
    // The frame type is a Pro control too, so Basic mode falls back to the
    // discipline default instead of calculating with a hidden choice.
    mtbSuspension: getDefaultMtbSuspension(input.bike.bikeType) ?? undefined,
  }
}

/**
 * Applies a discipline change: both wheels receive the fresh preset of that
 * bike type (`@/core/defaults`), so picking a fat bike immediately yields
 * 100 mm tires on 80 mm rims and a road bike 28 mm on 19 mm. The luggage
 * distribution follows the discipline too (rear rack for touring, front cargo
 * for a cargo bike, bikepacking elsewhere), and so do the MTB frame type and the
 * typical surface (cyclocross starts in the mud).
 */
export function applyBikeType(input: CalculationInput, bikeType: BikeType): CalculationInput {
  const wheel = getDefaultWheelSpec(bikeType)

  return {
    ...input,
    surface: nextSurfaceType(input.bike.bikeType, input.surface, bikeType),
    luggageDistribution: getDefaultLuggageDistribution(bikeType),
    mtbSuspension: nextMtbSuspension(input.bike.bikeType, input.mtbSuspension, bikeType),
    bike: {
      ...input.bike,
      bikeType,
      frontWheel: { ...wheel },
      rearWheel: { ...wheel },
    },
  }
}

/**
 * Surface after a discipline change.
 *
 * A surface the rider picked by hand (i.e. one that is not the previous
 * discipline's default) survives the switch; otherwise the new discipline's
 * typical surface applies — so a cyclocross preset lands on `Грязь / Снег / Песок`
 * and an MTB preset on `МТБ трейл / Корни` without any extra tap. Legacy keys are
 * normalized first, so a stored preset can never leak an obsolete surface.
 */
function nextSurfaceType(
  previousBikeType: BikeType,
  current: SurfaceType,
  nextBikeType: BikeType,
): SurfaceType {
  const nextDefault = getDefaultSurfaceType(nextBikeType)
  const previousDefault = getDefaultSurfaceType(previousBikeType)
  const currentSurface = normalizeSurface(current) ?? previousDefault
  return currentSurface === previousDefault ? nextDefault : currentSurface
}

/**
 * Frame type after a discipline change.
 *
 * A stored choice that differs from the previous discipline's default is a manual
 * override and survives the switch; otherwise the new discipline's default
 * applies (XC → hardtail, trail / enduro / DH → full suspension), and a non-MTB
 * bike clears the field because it has no frame choice at all.
 */
function nextMtbSuspension(
  previousBikeType: BikeType,
  current: MtbSuspension | undefined,
  nextBikeType: BikeType,
): MtbSuspension | undefined {
  const nextDefault = getDefaultMtbSuspension(nextBikeType)
  if (nextDefault === null) {
    return undefined
  }

  const currentChoice = normalizeMtbSuspension(current)
  const previousDefault = getDefaultMtbSuspension(previousBikeType)
  const isManualOverride =
    currentChoice !== null && previousDefault !== null && currentChoice !== previousDefault
  return isManualOverride ? currentChoice : nextDefault
}

/**
 * Applies a wheel-size change to both wheels.
 *
 * The diameter is the only thing that moves for most disciplines, so a 28 mm
 * road tire finally ridden on 650b keeps its width. A folding bike is the one
 * exception: its 16" wheel takes ~35 mm where the 20" balloon runs ~45 mm, so
 * switching the wheel size also applies the casing that fits it
 * (`getTireWidthForWheelDiameter()`).
 */
export function applyWheelDiameter(
  input: CalculationInput,
  diameter: WheelDiameter,
): CalculationInput {
  const { frontWheel, rearWheel } = input.bike
  if (frontWheel.diameter === diameter && rearWheel.diameter === diameter) {
    return input
  }

  const tireWidthMm = getTireWidthForWheelDiameter(input.bike.bikeType, diameter)
  const patch: Partial<WheelSpec> = tireWidthMm === null ? { diameter } : { diameter, tireWidthMm }

  return {
    ...input,
    bike: {
      ...input.bike,
      frontWheel: { ...frontWheel, ...patch },
      rearWheel: { ...rearWheel, ...patch },
    },
  }
}

/**
 * Reads the Pro-mode settings of any source (form input or stored preset),
 * filling gaps with the neutral defaults and clamping the temperatures to the
 * stepper window so the UI never shows an unreachable value.
 *
 * The ride priority is normalized too: presets stored before it existed (or
 * carrying an unknown value) fall back to `'balance'`, and Basic mode is always
 * `'balance'` no matter what the source says. The rim-inflation toggle follows
 * the same rule: only an explicit `false` from a Pro-mode source disables the
 * ballooning estimate, Basic mode always estimates it.
 */
export function resolveProSettings(source: Partial<ProSettings>): ProSettings {
  const isProMode = source.isProMode === true
  return {
    isProMode,
    ridePriority: isProMode
      ? resolveRidePriority(source.ridePriority)
      : DEFAULT_PRO_SETTINGS.ridePriority,
    inflationTempC: resolveTemperatureC(
      source.inflationTempC,
      DEFAULT_PRO_SETTINGS.inflationTempC,
    ),
    ridingTempC: resolveTemperatureC(source.ridingTempC, DEFAULT_PRO_SETTINGS.ridingTempC),
    estimateRimInflation: isProMode
      ? source.estimateRimInflation !== false
      : DEFAULT_ESTIMATE_RIM_INFLATION,
  }
}

/** Missing, legacy or malformed priorities fall back to the neutral `balance`. */
function resolveRidePriority(ridePriority: RidePriority | undefined): RidePriority {
  return ridePriority === 'comfort' || ridePriority === 'speed' || ridePriority === 'balance'
    ? ridePriority
    : DEFAULT_PRO_SETTINGS.ridePriority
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
 * luggage distribution, MTB frame type, mode, ride priority, the rim-inflation
 * toggle, temperatures and both wheel specs). Optional fields are resolved
 * first, so a preset saved before those
 * fields existed is compared against the neutral defaults instead of looking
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
    resolveSurfaceType(input.surface, input.bike.bikeType) !==
      resolveSurfaceType(activeBike.surface, activeBike.bikeType) ||
    resolveLuggageDistribution(input.luggageDistribution, input.bike.bikeType) !==
      resolveLuggageDistribution(activeBike.luggageDistribution, activeBike.bikeType) ||
    resolveMtbSuspension(input.bike.bikeType, input.mtbSuspension) !==
      resolveMtbSuspension(activeBike.bikeType, activeBike.mtbSuspension) ||
    !isSameValue(input.riderWeightKg, activeBike.riderWeightKg) ||
    !isSameValue(input.gearWeightKg, activeBike.gearWeightKg) ||
    !isSameValue(input.bike.bikeWeightKg, activeBike.bikeWeightKg) ||
    inputPro.isProMode !== presetPro.isProMode ||
    inputPro.ridePriority !== presetPro.ridePriority ||
    inputPro.estimateRimInflation !== presetPro.estimateRimInflation ||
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

