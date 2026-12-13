import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { createDefaultInput } from '@/core/bikeProfile'
import { QUICK_PRESETS, applyQuickPreset, isQuickPresetActive } from '@/core/quickPresets'
import { inchesToTireWidthMm } from '@/core/tireWidth'

/**
 * Unit tests of the quick discipline presets (`preset_select` funnel step).
 *
 * A preset is a discipline + wheel size + tire width: applying it must start
 * from the discipline defaults of `@/core/defaults` (rim width, casing, luggage)
 * and then pin the two wheels, while the rider's own data stays untouched.
 */

describe('quick presets', () => {
  test('the strip offers exactly the three core disciplines', () => {
    const labels = QUICK_PRESETS.map((preset) => preset.label)
    assert.deepEqual(labels, ['Шоссе 28', 'Грэвел 40', 'МТБ 2.25"'])
    assert.deepEqual(
      QUICK_PRESETS.map((preset) => preset.bikeType),
      ['road', 'gravel', 'mtb_xc'],
    )
    assert.equal(QUICK_PRESETS[2].tireWidthMm, inchesToTireWidthMm(2.25))
  })

  test('applying a preset pins size and width on both wheels over the defaults', () => {
    const input = createDefaultInput(80)
    const gravel = applyQuickPreset(input, QUICK_PRESETS[1])

    assert.equal(gravel.bike.bikeType, 'gravel')
    assert.equal(gravel.bike.frontWheel.diameter, '700c')
    assert.equal(gravel.bike.rearWheel.diameter, '700c')
    assert.equal(gravel.bike.frontWheel.tireWidthMm, 40)
    assert.equal(gravel.bike.rearWheel.tireWidthMm, 40)
    // Discipline defaults follow: gravel runs a 24 mm rim, tubeless.
    assert.equal(gravel.bike.frontWheel.rimInnerWidthMm, 24)
    assert.equal(gravel.bike.frontWheel.tubeType, 'tubeless')
    // Rider data and the surface stay as entered.
    assert.equal(gravel.riderWeightKg, 80)
    assert.equal(gravel.surface, input.surface)
    // The source input is never mutated.
    assert.equal(input.bike.bikeType, 'road')
    assert.equal(input.bike.frontWheel.tireWidthMm, 28)
  })

  test('a preset is active only while the discipline and both wheels match it', () => {
    const gravel = applyQuickPreset(createDefaultInput(), QUICK_PRESETS[1])
    assert.equal(isQuickPresetActive(gravel, QUICK_PRESETS[1]), true)
    assert.equal(isQuickPresetActive(gravel, QUICK_PRESETS[0]), false)

    const widened = {
      ...gravel,
      bike: { ...gravel.bike, rearWheel: { ...gravel.bike.rearWheel, tireWidthMm: 42 } },
    }
    assert.equal(isQuickPresetActive(widened, QUICK_PRESETS[1]), false)
  })
})
