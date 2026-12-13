import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { calculateTirePressure } from '@/core/calculator'
import {
  DEFAULT_ESTIMATE_RIM_INFLATION,
  DEFAULT_INPUT,
  DEFAULT_PRO_SETTINGS,
} from '@/core/defaults'
import { applyModeSwitch, resolveProSettings } from '@/core/inputState'
import type { CalculationInput, PressureResult, WheelSpec } from '@/types/calculator'

/**
 * Unit tests of the rim-inflation toggle (v2.0 Step 4, `TASK.md`).
 *
 * The Pro-mode toggle «Учитывать раздутие от обода» decides how the engine reads
 * the entered tire width:
 *
 *   - checked (default, `estimateRimInflation: true`) — the width is the nominal
 *     casing width, which the inner rim widens or pinches, so
 *     `W_eff = W_nom + 0.42 × (W_rim − W_ref(W_nom))`,
 *   - unchecked (`false`) — the rider measured the mounted casing with a caliper,
 *     so the rim term is skipped and `W_eff = W_nom` whatever the rim width.
 *
 * Both branches are checked through the public result fields
 * `effectiveFrontWidthMm` / `effectiveRearWidthMm` and through their effect on
 * the pressure of both wheels.
 */

/** Tolerance of the 0.1 mm rounding of the reported effective widths. */
const WIDTH_TOLERANCE_MM = 0.05

/** One wheel under test: nominal / measured casing width and the inner rim width. */
interface WheelSetup {
  readonly tireWidthMm: number
  readonly rimInnerWidthMm: number
}

/** Input under test plus the two wheels and the toggle position. */
interface ToggleSetup {
  readonly front: WheelSetup
  readonly rear?: WheelSetup
  /** `undefined` leaves the field out entirely (legacy caller / default path). */
  readonly estimateRimInflation?: boolean
  readonly isProMode?: boolean
}

/** Rider whose pressures sit far enough above the 1-decimal rounding step. */
const REFERENCE_RIDER_KG = 90

/** A hooked alloy gravel wheel of the requested casing and rim width. */
function buildWheel(setup: WheelSetup): WheelSpec {
  return {
    diameter: '700c',
    tireWidthMm: setup.tireWidthMm,
    tubeType: 'tubeless',
    rimInnerWidthMm: setup.rimInnerWidthMm,
    rimType: 'hooked',
    rimMaterial: 'alloy',
    casingType: 'standard',
  }
}

/** Complete Pro-mode gravel input; the rear wheel copies the front one by default. */
function buildInput(setup: ToggleSetup): CalculationInput {
  const frontWheel = buildWheel(setup.front)
  const rearWheel = buildWheel(setup.rear ?? setup.front)
  return {
    riderWeightKg: REFERENCE_RIDER_KG,
    gearWeightKg: 0,
    surface: 'gravel_light',
    bike: { bikeType: 'gravel', bikeWeightKg: 9, frontWheel, rearWheel },
    isProMode: setup.isProMode ?? true,
    ...(setup.estimateRimInflation === undefined
      ? {}
      : { estimateRimInflation: setup.estimateRimInflation }),
  }
}

function calculate(setup: ToggleSetup): PressureResult {
  return calculateTirePressure(buildInput(setup))
}

function expectWidth(actual: number | undefined, expectedMm: number, label: string): void {
  assert.ok(actual !== undefined, `${label}: the effective width must be reported`)
  assert.ok(
    Math.abs(actual - expectedMm) <= WIDTH_TOLERANCE_MM,
    `${label}: expected ~${expectedMm} mm, received ${actual} mm`,
  )
}

describe('v2.0 Step 4: rim inflation toggle', () => {
  test('1. The flag defaults to `true` and an omitted value equals the explicit one', () => {
    assert.equal(DEFAULT_ESTIMATE_RIM_INFLATION, true)
    assert.equal(DEFAULT_PRO_SETTINGS.estimateRimInflation, true)
    assert.equal(DEFAULT_INPUT.estimateRimInflation, true)

    const omitted = calculate({ front: { tireWidthMm: 40, rimInnerWidthMm: 30 } })
    const explicit = calculate({
      front: { tireWidthMm: 40, rimInnerWidthMm: 30 },
      estimateRimInflation: true,
    })

    assert.deepEqual(omitted, explicit, 'a missing toggle must keep the ballooning estimate')
    expectWidth(omitted.effectiveFrontWidthMm, 42.9, 'front')
    expectWidth(omitted.effectiveRearWidthMm, 42.9, 'rear')
  })

  test('2. A rim at the ETRTO reference width keeps the nominal width', () => {
    // 40 mm casing → ~23 mm reference rim, 28 mm casing → 19 mm reference rim.
    expectWidth(
      calculate({ front: { tireWidthMm: 40, rimInnerWidthMm: 23 } }).effectiveFrontWidthMm,
      40,
      '40 mm on 23 mm rim',
    )
    expectWidth(
      calculate({ front: { tireWidthMm: 28, rimInnerWidthMm: 19 } }).effectiveFrontWidthMm,
      28,
      '28 mm on 19 mm rim',
    )
  })

  test('3. A wider rim expands the casing, a narrower one pinches it', () => {
    // A 33 mm casing: the narrow end of the volume curve, where the rim pinch is
    // still clearly visible above the 0.1 bar output resolution.
    const narrow = calculate({ front: { tireWidthMm: 33, rimInnerWidthMm: 19 } })
    const reference = calculate({ front: { tireWidthMm: 33, rimInnerWidthMm: 21 } })
    const wide = calculate({ front: { tireWidthMm: 33, rimInnerWidthMm: 30 } })

    expectWidth(narrow.effectiveFrontWidthMm, 32.3, 'narrow rim')
    expectWidth(reference.effectiveFrontWidthMm, 33.1, 'reference rim')
    expectWidth(wide.effectiveFrontWidthMm, 36.9, 'wide rim')

    // More air volume → less pressure: the clamped pinch is the firmest setup.
    assert.ok(
      narrow.front.bar > reference.front.bar && reference.front.bar > wide.front.bar,
      `pressure must fall as the rim widens: ${narrow.front.bar} / ${reference.front.bar} / ${wide.front.bar} bar`,
    )
  })

  test('4. `estimateRimInflation: false` sets W_eff = W_nom for every rim width', () => {
    const rimWidthsMm = [13, 19, 23, 30, 45, 80]
    const results = rimWidthsMm.map((rimInnerWidthMm) =>
      calculate({
        front: { tireWidthMm: 40, rimInnerWidthMm },
        estimateRimInflation: false,
      }),
    )

    for (const [index, result] of results.entries()) {
      const rimInnerWidthMm = rimWidthsMm[index]
      expectWidth(result.effectiveFrontWidthMm, 40, `front on ${rimInnerWidthMm} mm rim`)
      expectWidth(result.effectiveRearWidthMm, 40, `rear on ${rimInnerWidthMm} mm rim`)
    }

    // The rim no longer influences the calculation at all.
    for (const result of results.slice(1)) {
      assert.deepEqual(result, results[0], 'caliper mode must ignore the rim width')
    }
  })

  test('5. The toggle moves the pressure in the expected direction', () => {
    // A 33 mm casing keeps both directions clearly above the 0.1 bar rounding.
    const estimateWide = calculate({ front: { tireWidthMm: 33, rimInnerWidthMm: 30 } })
    const caliperWide = calculate({
      front: { tireWidthMm: 33, rimInnerWidthMm: 30 },
      estimateRimInflation: false,
    })
    // A 30 mm rim balloons a 33 mm casing to ~36.9 mm: without the estimate the
    // engine works with the narrower 33 mm casing, i.e. a firmer setup.
    assert.ok(
      caliperWide.front.bar > estimateWide.front.bar,
      `caliper mode must be firmer on a wide rim: ${caliperWide.front.bar} vs ${estimateWide.front.bar} bar`,
    )

    const estimateNarrow = calculate({ front: { tireWidthMm: 33, rimInnerWidthMm: 19 } })
    const caliperNarrow = calculate({
      front: { tireWidthMm: 33, rimInnerWidthMm: 19 },
      estimateRimInflation: false,
    })
    // A 19 mm rim pinches the casing to ~32.3 mm, so the measured 33 mm is the
    // wider (softer) one.
    assert.ok(
      caliperNarrow.front.bar < estimateNarrow.front.bar,
      `caliper mode must be softer on a narrow rim: ${caliperNarrow.front.bar} vs ${estimateNarrow.front.bar} bar`,
    )
  })

  test('6. Each wheel reports its own effective width', () => {
    const estimated = calculate({
      front: { tireWidthMm: 40, rimInnerWidthMm: 30 },
      rear: { tireWidthMm: 45, rimInnerWidthMm: 30 },
    })
    expectWidth(estimated.effectiveFrontWidthMm, 42.9, 'front')
    expectWidth(estimated.effectiveRearWidthMm, 47.3, 'rear')

    const measured = calculate({
      front: { tireWidthMm: 40, rimInnerWidthMm: 30 },
      rear: { tireWidthMm: 45, rimInnerWidthMm: 30 },
      estimateRimInflation: false,
    })
    expectWidth(measured.effectiveFrontWidthMm, 40, 'front')
    expectWidth(measured.effectiveRearWidthMm, 45, 'rear')
  })

  test('7. Pro-mode state: explicit `false` survives, Basic mode always estimates', () => {
    // Pro mode keeps the rider's choice, including the default when unset.
    assert.equal(resolveProSettings({ isProMode: true }).estimateRimInflation, true)
    assert.equal(
      resolveProSettings({ isProMode: true, estimateRimInflation: true }).estimateRimInflation,
      true,
    )
    assert.equal(
      resolveProSettings({ isProMode: true, estimateRimInflation: false }).estimateRimInflation,
      false,
    )

    // Basic mode never shows the toggle, so a hidden `false` cannot leak in.
    assert.equal(
      resolveProSettings({ isProMode: false, estimateRimInflation: false }).estimateRimInflation,
      true,
    )

    // Leaving Pro mode resets the toggle together with the other Pro overrides.
    const proInput = buildInput({
      front: { tireWidthMm: 40, rimInnerWidthMm: 30 },
      estimateRimInflation: false,
    })
    const basicInput = applyModeSwitch(proInput, false)
    assert.equal(basicInput.estimateRimInflation, true)
    assert.equal(basicInput.isProMode, false)
    // ... so the Basic calculation is the ballooning one again.
    expectWidth(calculateTirePressure(basicInput).effectiveFrontWidthMm, 42.9, 'basic mode')
  })
})
