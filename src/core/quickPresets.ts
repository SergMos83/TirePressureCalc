import { applyBikeType } from '@/core/inputState'
import { inchesToTireWidthMm } from '@/core/tireWidth'
import type { BikeType, CalculationInput, WheelDiameter } from '@/types/calculator'

/**
<<<<<<< HEAD
 * One-tap setups of the quick-presets strip under the header.
 *
 * Pure module (see `.clinerules` §3): a preset is a discipline + wheel size +
 * tire width. Applying it starts from the discipline defaults (`applyBikeType`,
 * so rim width, casing and luggage follow) and then pins the diameter and width
 * on both wheels — rider weight, surface and Pro settings stay untouched.
=======
 * One-tap setups of the presets strip under the header.
 *
 * Pure module (see `.clinerules` §3): a preset is a discipline + wheel size +
 * tire width. Applying it starts from the discipline defaults (`applyBikeType`,
 * so rim width / casing / luggage follow) and then pins the diameter and width
 * on both wheels — weights, surface and Pro settings stay untouched.
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
 */

export interface QuickPreset {
  readonly id: string
  readonly label: string
  readonly bikeType: BikeType
  readonly diameter: WheelDiameter
  readonly tireWidthMm: number
}

export const QUICK_PRESETS: readonly QuickPreset[] = [
<<<<<<< HEAD
  { id: 'road-28', label: 'Шоссе 28', bikeType: 'road', diameter: '700c', tireWidthMm: 28 },
  { id: 'gravel-40', label: 'Грэвел 40', bikeType: 'gravel', diameter: '700c', tireWidthMm: 40 },
=======
  { id: 'road-28', label: 'Шоссе 28мм', bikeType: 'road', diameter: '700c', tireWidthMm: 28 },
  { id: 'gravel-40', label: 'Грэвел 40мм', bikeType: 'gravel', diameter: '700c', tireWidthMm: 40 },
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
  {
    id: 'mtb-225',
    label: 'МТБ 2.25"',
    bikeType: 'mtb_xc',
    diameter: '29',
    tireWidthMm: inchesToTireWidthMm(2.25),
  },
<<<<<<< HEAD
]

/** Applies the discipline defaults, then the preset's wheel size and width. */
export function applyQuickPreset(input: CalculationInput, preset: QuickPreset): CalculationInput {
  const base = applyBikeType(input, preset.bikeType)
  const patch = { diameter: preset.diameter, tireWidthMm: preset.tireWidthMm }

=======
  { id: 'minivelo-20', label: 'Минивело 20"', bikeType: 'folding', diameter: '20', tireWidthMm: 45 },
]

export function applyQuickPreset(input: CalculationInput, preset: QuickPreset): CalculationInput {
  const base = applyBikeType(input, preset.bikeType)
  const patch = { diameter: preset.diameter, tireWidthMm: preset.tireWidthMm }
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
  return {
    ...base,
    bike: {
      ...base.bike,
      frontWheel: { ...base.bike.frontWheel, ...patch },
      rearWheel: { ...base.bike.rearWheel, ...patch },
    },
  }
}

<<<<<<< HEAD
/** A preset is active while the discipline, size and both widths still match it. */
=======
/** A preset is "active" while the discipline, size and both widths still match it. */
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2
export function isQuickPresetActive(input: CalculationInput, preset: QuickPreset): boolean {
  const { bikeType, frontWheel, rearWheel } = input.bike
  return (
    bikeType === preset.bikeType &&
    frontWheel.diameter === preset.diameter &&
    rearWheel.diameter === preset.diameter &&
    frontWheel.tireWidthMm === preset.tireWidthMm &&
    rearWheel.tireWidthMm === preset.tireWidthMm
  )
}
