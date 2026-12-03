import { applyBikeType } from '@/core/inputState'
import { inchesToTireWidthMm } from '@/core/tireWidth'
import type { BikeType, CalculationInput, WheelDiameter } from '@/types/calculator'

/**
 * One-tap setups of the presets strip under the header.
 *
 * Pure module (see `.clinerules` §3): a preset is a discipline + wheel size +
 * tire width. Applying it starts from the discipline defaults (`applyBikeType`,
 * so rim width / casing / luggage follow) and then pins the diameter and width
 * on both wheels — weights, surface and Pro settings stay untouched.
 */

export interface QuickPreset {
  readonly id: string
  readonly label: string
  readonly bikeType: BikeType
  readonly diameter: WheelDiameter
  readonly tireWidthMm: number
}

export const QUICK_PRESETS: readonly QuickPreset[] = [
  { id: 'road-28', label: 'Шоссе 28мм', bikeType: 'road', diameter: '700c', tireWidthMm: 28 },
  { id: 'gravel-40', label: 'Грэвел 40мм', bikeType: 'gravel', diameter: '700c', tireWidthMm: 40 },
  {
    id: 'mtb-225',
    label: 'МТБ 2.25"',
    bikeType: 'mtb_xc',
    diameter: '29',
    tireWidthMm: inchesToTireWidthMm(2.25),
  },
  { id: 'minivelo-20', label: 'Минивело 20"', bikeType: 'folding', diameter: '20', tireWidthMm: 45 },
]

export function applyQuickPreset(input: CalculationInput, preset: QuickPreset): CalculationInput {
  const base = applyBikeType(input, preset.bikeType)
  const patch = { diameter: preset.diameter, tireWidthMm: preset.tireWidthMm }
  return {
    ...base,
    bike: {
      ...base.bike,
      frontWheel: { ...base.bike.frontWheel, ...patch },
      rearWheel: { ...base.bike.rearWheel, ...patch },
    },
  }
}

/** A preset is "active" while the discipline, size and both widths still match it. */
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
