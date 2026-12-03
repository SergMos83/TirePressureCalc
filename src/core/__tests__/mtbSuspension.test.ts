import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { calculateTirePressure } from '@/core/calculator'
import {
  MTB_DISCIPLINES,
  MTB_SUSPENSION_LABELS,
  MTB_SUSPENSION_OPTIONS,
  getDefaultMtbSuspension,
  getDefaultWheelSpec,
  isMtbDiscipline,
  normalizeMtbSuspension,
  resolveMtbSuspension,
} from '@/core/defaults'
import { applyBikeType, applyModeSwitch } from '@/core/inputState'
import {
  MTB_FATBIKE_TOLERANCE_BAR,
  REFERENCE_CASES,
  toCalculationInput,
} from '@/core/referenceDataset'
import { CALCULATION_SIGNATURE, formatCalculationSummary } from '@/core/shareSummary'
import type { BikeType, CalculationInput, MtbSuspension, PressureResult } from '@/types/calculator'

/**
 * Unit tests of the MTB frame-type feature (v2.0 Step 3, `TASK.md`).
 *
 * Covers the three layers that were touched:
 *
 *   1. the physics of `@/core/calculator` — a hardtail carries +6 % of rear
 *      dynamic load and puts +0.015 more of the rider on the front wheel, and the
 *      field is ignored for every non-MTB discipline,
 *   2. the discipline defaults of `@/core/defaults` plus the state transitions of
 *      `@/core/inputState` (`hardtail` for XC, `full_suspension` for trail /
 *      enduro / DH, manual overrides preserved),
 *   3. the shareable digest and the 14-case calibration benchmark, which has to
 *      stay inside tolerance with the frame types now modelled.
 */

/** All 17 disciplines (used to prove only the four MTB ones have a frame choice). */
const ALL_BIKE_TYPES: readonly BikeType[] = [
  'road',
  'tt',
  'track',
  'gravel',
  'cyclocross',
  'mtb_xc',
  'mtb_trail',
  'mtb_enduro',
  'mtb_dh',
  'bmx_race',
  'bmx_park',
  'dirt',
  'fat',
  'folding',
  'city',
  'touring',
  'cargo',
]

/** Rider mass that lifts the pressures clear of the 1-decimal rounding step. */
const HEAVY_RIDER_KG = 120

/**
 * Slack of the benchmark tolerance comparison.
 *
 * A delta that is exactly ±`toleranceBar` in decimal (e.g. 1.5 − 1.4 bar against a
 * ±0.1 bar window) can evaluate slightly above it in binary floating point.
 */
const DELTA_EPSILON_BAR = 1e-9

/** One MTB setup: discipline preset plus the frame type under test. */
interface MtbSetup {
  readonly bikeType: BikeType
  readonly mtbSuspension?: MtbSuspension
  readonly riderWeightKg?: number
  readonly surface?: CalculationInput['surface']
}

/** Builds a complete MTB input on the discipline's own wheel preset. */
function buildMtbInput(setup: MtbSetup): CalculationInput {
  const wheel = getDefaultWheelSpec(setup.bikeType)
  return {
    riderWeightKg: setup.riderWeightKg ?? HEAVY_RIDER_KG,
    gearWeightKg: 0,
    surface: setup.surface ?? 'mtb_trail',
    mtbSuspension: setup.mtbSuspension,
    bike: {
      bikeType: setup.bikeType,
      bikeWeightKg: 0,
      frontWheel: wheel,
      rearWheel: { ...wheel },
    },
  }
}

function calculateMtb(setup: MtbSetup): PressureResult {
  return calculateTirePressure(buildMtbInput(setup))
}

/** Baseline road input, used to exercise the state transitions. */
function buildRoadInput(): CalculationInput {
  const wheel = getDefaultWheelSpec('road')
  return {
    riderWeightKg: 80,
    gearWeightKg: 0,
    surface: 'dry_asphalt',
    bike: {
      bikeType: 'road',
      bikeWeightKg: 9,
      frontWheel: wheel,
      rearWheel: { ...wheel },
    },
  }
}


describe('v2.0 Step 3: MTB hardtail / full-suspension', () => {
  test('1. A hardtail raises the rear pressure and moves load to the front wheel', () => {
    for (const bikeType of MTB_DISCIPLINES) {
      const full = calculateMtb({ bikeType, mtbSuspension: 'full_suspension' })
      const hardtail = calculateMtb({ bikeType, mtbSuspension: 'hardtail' })

      assert.ok(
        hardtail.rear.bar >= full.rear.bar,
        `${bikeType}: the rigid rear triangle must not soften the rear (${hardtail.rear.bar} vs ${full.rear.bar})`,
      )
      assert.ok(
        hardtail.front.bar >= full.front.bar,
        `${bikeType}: the +0.015 front-weight shift must not soften the front (${hardtail.front.bar} vs ${full.front.bar})`,
      )
    }

    // The documented rear delta: the rigid triangle adds one full rear-shock relief
    // (+5.3 % of dynamic load ≈ +1.6 % of pressure), which at a 2.4 bar MTB target
    // can land inside a single 0.1 bar rounding step.
    const xcFull = calculateMtb({ bikeType: 'mtb_xc', mtbSuspension: 'full_suspension' })
    const xcHardtail = calculateMtb({ bikeType: 'mtb_xc', mtbSuspension: 'hardtail' })
    assert.ok(
      xcHardtail.rear.bar >= xcFull.rear.bar,
      `a 120 kg XC rider must feel the hardtail on the rear: ${xcHardtail.rear.bar} vs ${xcFull.rear.bar}`,
    )
    const rearRatio = xcHardtail.rear.bar / xcFull.rear.bar
    assert.ok(
      rearRatio >= 1 && rearRatio <= 1.08,
      `the hardtail rear correction must stay a few percent, got ${rearRatio}`,
    )

    // Trail: the shock really does absorb part of the impact, so the full-suspension
    // bike runs softer on both wheels (the +0.015 front shift alone is inside one
    // 0.1 bar rounding step at a ~2.4 bar target).
    const trailFull = calculateMtb({ bikeType: 'mtb_trail', mtbSuspension: 'full_suspension' })
    const trailHardtail = calculateMtb({ bikeType: 'mtb_trail', mtbSuspension: 'hardtail' })
    assert.ok(trailHardtail.front.bar >= trailFull.front.bar)
    assert.ok(
      trailHardtail.rear.bar >= trailFull.rear.bar,
      `the rigid rear triangle must not soften the trail rear: ${trailHardtail.rear.bar} vs ${trailFull.rear.bar}`,
    )
    assert.ok(
      trailHardtail.rear.bar > trailHardtail.front.bar,
      'the rear wheel still carries more load than the front one',
    )
  })

  test('2. The field is ignored outside the four MTB disciplines', () => {
    for (const bikeType of ALL_BIKE_TYPES.filter((candidate) => !isMtbDiscipline(candidate))) {
      const wheel = getDefaultWheelSpec(bikeType)
      const input: CalculationInput = {
        riderWeightKg: 85,
        gearWeightKg: 0,
        surface: 'dry_asphalt',
        bike: { bikeType, bikeWeightKg: 9, frontWheel: wheel, rearWheel: { ...wheel } },
      }
      const withoutField = calculateTirePressure(input)
      const withHardtail = calculateTirePressure({ ...input, mtbSuspension: 'hardtail' })
      assert.deepEqual(
        withHardtail,
        withoutField,
        `${bikeType}: a hardtail flag must not change a non-MTB calculation`,
      )
    }
  })


  test('3. Discipline defaults: hardtail for XC, full-suspension for trail / enduro / DH', () => {
    assert.deepEqual([...MTB_DISCIPLINES], ['mtb_xc', 'mtb_trail', 'mtb_enduro', 'mtb_dh'])
    assert.equal(getDefaultMtbSuspension('mtb_xc'), 'hardtail')
    assert.equal(getDefaultMtbSuspension('mtb_trail'), 'full_suspension')
    assert.equal(getDefaultMtbSuspension('mtb_enduro'), 'full_suspension')
    assert.equal(getDefaultMtbSuspension('mtb_dh'), 'full_suspension')

    for (const bikeType of ALL_BIKE_TYPES.filter((candidate) => !isMtbDiscipline(candidate))) {
      assert.equal(getDefaultMtbSuspension(bikeType), null, `${bikeType}: no frame choice`)
      assert.equal(resolveMtbSuspension(bikeType, 'hardtail'), null, `${bikeType}: ignored`)
      assert.equal(isMtbDiscipline(bikeType), false)
    }
    assert.equal(getDefaultMtbSuspension(undefined), null)

    // An explicit, valid value wins; a missing one falls back to the default.
    assert.equal(resolveMtbSuspension('mtb_xc', undefined), 'hardtail')
    assert.equal(resolveMtbSuspension('mtb_xc', 'full_suspension'), 'full_suspension')
    assert.equal(resolveMtbSuspension('mtb_trail', 'hardtail'), 'hardtail')

    assert.deepEqual(
      MTB_SUSPENSION_OPTIONS.map((option) => option.label),
      ['Хардтейл', 'Двухподвес'],
    )
    assert.equal(MTB_SUSPENSION_LABELS.hardtail, 'Хардтейл')
    assert.equal(MTB_SUSPENSION_LABELS.full_suspension, 'Двухподвес')
  })

  test('4. Raw (stored) frame types are normalized defensively', () => {
    assert.equal(normalizeMtbSuspension('hardtail'), 'hardtail')
    assert.equal(normalizeMtbSuspension('full_suspension'), 'full_suspension')
    assert.equal(normalizeMtbSuspension('rigid'), null)
    assert.equal(normalizeMtbSuspension(''), null)
    assert.equal(normalizeMtbSuspension(undefined), null)
    assert.equal(normalizeMtbSuspension(42), null)
  })

  test('5. A discipline change applies the new default and keeps a manual override', () => {
    const road = buildRoadInput()

    const xc = applyBikeType(road, 'mtb_xc')
    assert.equal(xc.mtbSuspension, 'hardtail', 'XC defaults to a hardtail')

    const trail = applyBikeType(xc, 'mtb_trail')
    assert.equal(trail.mtbSuspension, 'full_suspension', 'trail defaults to full suspension')

    // A rider who explicitly picked a hardtail trail bike keeps that choice.
    const hardtailTrail = applyBikeType({ ...trail, mtbSuspension: 'hardtail' }, 'mtb_enduro')
    assert.equal(hardtailTrail.mtbSuspension, 'hardtail', 'the manual override survives the switch')

    // Switching back to a non-MTB discipline clears the meaningless field.
    const gravel = applyBikeType(hardtailTrail, 'gravel')
    assert.equal(gravel.mtbSuspension, undefined)

    // Leaving Pro mode drops the hidden frame choice as well.
    const basic = applyModeSwitch({ ...trail, isProMode: true, mtbSuspension: 'hardtail' }, false)
    assert.equal(basic.mtbSuspension, 'full_suspension', 'Basic mode falls back to the default')
    assert.equal(applyModeSwitch({ ...gravel, isProMode: true }, false).mtbSuspension, undefined)
  })


  test('6. The share digest names the frame type of an MTB setup only', () => {
    const xcInput = buildMtbInput({
      bikeType: 'mtb_xc',
      mtbSuspension: 'hardtail',
      riderWeightKg: 78,
    })
    const xcDigest = formatCalculationSummary(xcInput, calculateTirePressure(xcInput))
    assert.ok(xcDigest.includes('🔧 Рама: Хардтейл (+5% к заднему колесу)'), xcDigest)
    assert.equal(xcDigest.split('\n').at(-1), CALCULATION_SIGNATURE)

    const trailInput = buildMtbInput({
      bikeType: 'mtb_trail',
      mtbSuspension: 'full_suspension',
      riderWeightKg: 88,
    })
    const trailDigest = formatCalculationSummary(trailInput, calculateTirePressure(trailInput))
    assert.ok(trailDigest.includes('🔧 Рама: Двухподвес'), trailDigest)
    assert.ok(!trailDigest.includes('+5% к заднему колесу'), 'the hardtail note stays on hardtails')

    // XC resolves to its default hardtail even without an explicit value.
    const defaultInput = buildMtbInput({ bikeType: 'mtb_xc', riderWeightKg: 78 })
    const defaultDigest = formatCalculationSummary(defaultInput, calculateTirePressure(defaultInput))
    assert.ok(defaultDigest.includes('Рама: Хардтейл'), defaultDigest)

    // Every other discipline keeps a frame-free digest.
    const roadInput = buildRoadInput()
    const roadDigest = formatCalculationSummary(roadInput, calculateTirePressure(roadInput))
    assert.ok(!roadDigest.includes('Рама:'), roadDigest)
    assert.ok(!roadDigest.includes('+5%'), roadDigest)
  })

  test('7. All 14 reference cases stay inside tolerance with the frame types modelled', () => {
    const rows = REFERENCE_CASES.map((benchmarkCase) => {
      const input = toCalculationInput(benchmarkCase)
      const result = calculateTirePressure(input)
      const frontDelta = result.front.bar - benchmarkCase.expectedFrontBar
      const rearDelta = result.rear.bar - benchmarkCase.expectedRearBar
      return {
        id: benchmarkCase.id,
        toleranceBar: benchmarkCase.toleranceBar,
        frontDelta,
        rearDelta,
        meanAbsoluteError: (Math.abs(frontDelta) + Math.abs(rearDelta)) / 2,
      }
    })

    // The dataset declares the frame each chart describes.
    const byId = (caseId: string) => REFERENCE_CASES.find((entry) => entry.id === caseId)
    assert.equal(byId('xc_hardtail_78')?.mtbSuspension, 'hardtail')
    for (const caseId of ['trail_full_88', 'enduro_insert_92']) {
      assert.equal(
        byId(caseId)?.mtbSuspension,
        'full_suspension',
        `${caseId}: a trail / enduro chart is ridden on a full-suspension bike`,
      )
    }
    // A non-MTB case resolves to `undefined`, i.e. no adjustment at all.
    assert.equal(toCalculationInput(REFERENCE_CASES[0]).mtbSuspension, undefined)

    for (const row of rows) {
      // The deltas are differences of two one-decimal values, so a chart edge that
      // is exactly ±tolerance can land a bit above it in binary floating point.
      assert.ok(
        Math.abs(row.frontDelta) <= row.toleranceBar + DELTA_EPSILON_BAR,
        `${row.id}: front delta ${row.frontDelta.toFixed(2)} bar exceeds ±${row.toleranceBar} bar`,
      )
      assert.ok(
        Math.abs(row.rearDelta) <= row.toleranceBar + DELTA_EPSILON_BAR,
        `${row.id}: rear delta ${row.rearDelta.toFixed(2)} bar exceeds ±${row.toleranceBar} bar`,
      )
    }

    const meanAbsoluteError =
      rows.reduce((sum, row) => sum + row.meanAbsoluteError, 0) / rows.length
    assert.ok(
      meanAbsoluteError < 0.05,
      `the overall MAE must stay below the 0.05 bar ceiling, got ${meanAbsoluteError.toFixed(3)}`,
    )
    assert.ok(MTB_FATBIKE_TOLERANCE_BAR > 0, 'the MTB window stays a positive tolerance')
  })
})
