import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  calculateTirePressure,
  disciplineImpactFactor,
  referenceRimWidthMm,
  surfaceMultiplier,
} from '@/core/calculator'
import type {
  BikeType,
  CasingType,
  PressureResult,
  SurfaceType,
  TubeType,
  WheelDiameter,
  WheelSpec,
} from '@/types/calculator'

/**
 * Tests of the v2.1 Step 16 physics refinements and the Step 17 monotonicity
 * guardrail (`TASK.md`).
 *
 * Four behaviours are pinned here, each through the public API:
 *
 *   1. the landing-impact multiplier is exactly `1` for every rolling discipline
 *      and sits in the calibrated 1.28–1.35 band for the three jump disciplines,
 *   2. `cobbles`, `mtb_trail` and `mud_snow_sand` are width-dependent — a road
 *      casing keeps its pressure on worn pavement, a wide gravel casing is run
 *      much softer on real pavé, and a cyclocross casing gives away the most in
 *      mud — smoothly and monotonically within each branch,
 *   3. `referenceRimWidthMm` blends the ETRTO power law into the floatation line
 *      over 55–70 mm, so neither its value nor its derivative jumps there,
 *   4. a wider casing never asks for more pressure on tarmac: the pressure is
 *      strictly non-increasing across 18–135 mm in 0.5 mm steps, tubed and
 *      tubeless alike (the tubeless-bell inversion guardrail of Step 17).
 */

/** Rim profile / material shared by every wheel fixture. */
const RIM_PROFILE = { rimType: 'hooked', rimMaterial: 'alloy' } as const

/** Every discipline without a landing impact (all but the three jump ones). */
const ROLLING_DISCIPLINES: readonly BikeType[] = [
  'road',
  'tt',
  'track',
  'gravel',
  'cyclocross',
  'mtb_xc',
  'mtb_trail',
  'mtb_enduro',
  'mtb_dh',
  'fat',
  'folding',
  'city',
  'touring',
  'cargo',
]

/** The jump / landing disciplines that carry the impact multiplier. */
const JUMP_DISCIPLINES: readonly BikeType[] = ['bmx_race', 'bmx_park', 'dirt']

/** One tubed casing of a fixture. */
function wheel(
  tireWidthMm: number,
  rimInnerWidthMm: number,
  diameter: WheelDiameter = '700c',
  casingType: CasingType = 'standard',
): WheelSpec {
  return {
    diameter,
    tireWidthMm,
    tubeType: 'tubes',
    rimInnerWidthMm,
    casingType,
    ...RIM_PROFILE,
  }
}

/** Runs the engine with the same wheel on both axles (every input spelled out). */
function run(
  bikeType: BikeType,
  surface: SurfaceType,
  spec: WheelSpec,
  riderWeightKg = 90,
): PressureResult {
  return calculateTirePressure({
    riderWeightKg,
    gearWeightKg: 0,
    surface,
    bike: { bikeType, bikeWeightKg: 0, frontWheel: spec, rearWheel: { ...spec } },
  })
}

/** Pressure on a surface divided by the dry-asphalt pressure of the very same wheel. */
function surfaceRatio(
  surface: SurfaceType,
  spec: WheelSpec,
  bikeType: BikeType = 'city',
  riderWeightKg = 90,
): number {
  const onSurface = run(bikeType, surface, spec, riderWeightKg).front.bar
  const onAsphalt = run(bikeType, 'dry_asphalt', spec, riderWeightKg).front.bar
  return onSurface / onAsphalt
}


describe('v2.1 Step 16: discipline landing-impact factor', () => {
  test('only the three jump disciplines carry an impact multiplier', () => {
    for (const bikeType of ROLLING_DISCIPLINES) {
      assert.equal(
        disciplineImpactFactor(bikeType),
        1,
        `${bikeType} must stay pure axle-load physics`,
      )
    }
    for (const bikeType of JUMP_DISCIPLINES) {
      const factor = disciplineImpactFactor(bikeType)
      assert.ok(
        factor >= 1.28 && factor <= 1.35,
        `${bikeType}: the impact factor must stay in the calibrated 1.28–1.35 band, got ${factor}`,
      )
    }
    // The race case is the one `bmx_race_80` calibrated, so it is the firmest.
    assert.ok(disciplineImpactFactor('bmx_race') > disciplineImpactFactor('bmx_park'))
    assert.ok(disciplineImpactFactor('bmx_park') > disciplineImpactFactor('dirt'))
  })

  test('the impact factor is the only pressure difference of an identical wheel', () => {
    // 20" / 44 mm casing — the wheel of the `bmx_race_80` benchmark.
    const spec = wheel(44, 24, '20')
    const road = run('road', 'dry_asphalt', spec, 80)
    const bmx = run('bmx_race', 'dry_asphalt', spec, 80)

    // road / touring / cargo share the 0.475 front share, so their identical
    // wheels must calculate identical pressures — no sneak-in discipline factor.
    const touring = run('touring', 'dry_asphalt', spec, 80)
    const cargo = run('cargo', 'dry_asphalt', spec, 80)
    assert.deepEqual(touring, road, 'a touring frame must not multiply the pressure')
    assert.deepEqual(cargo, road, 'a cargo frame must not multiply the pressure')

    const factor = disciplineImpactFactor('bmx_race')
    const frontRatio = bmx.front.bar / road.front.bar
    const rearRatio = bmx.rear.bar / road.rear.bar
    assert.ok(
      Math.abs(frontRatio - factor) <= 0.03,
      `the BMX front must be ~${factor}× the road one, got ${frontRatio}`,
    )
    assert.ok(
      Math.abs(rearRatio - factor) <= 0.03,
      `the BMX rear must be the same multiple, got ${rearRatio}`,
    )
    assert.ok(bmx.front.bar > road.front.bar, 'a landing needs the firmer casing')
  })
})

describe('v2.1 Step 16: width-dependent cobbles, trail & mud', () => {
  test('cobblestones hold a road casing near its pressure and relieve a wide gravel one', () => {
    const narrow = surfaceRatio('cobbles', wheel(25, 19), 'city', 110)
    const rising = surfaceRatio('cobbles', wheel(29, 19), 'city', 110)
    const plateau = surfaceRatio('cobbles', wheel(34, 19), 'city', 110)
    const wide = surfaceRatio('cobbles', wheel(45, 25), 'gravel', 110)

    // 0.84 at a 25 mm casing, the worn-pavement plateau by 34 mm, and then the
    // true-pavé branch: a wide gravel casing is run markedly softer.
    assert.ok(narrow >= 0.82 && narrow <= 0.87, `a 25 mm casing runs ~0.84× tarmac, got ${narrow}`)
    assert.ok(rising > narrow, `a 29 mm casing is already recovering: ${narrow} → ${rising}`)
    assert.ok(plateau >= 0.93 && plateau <= 0.99, `a 34 mm casing sits on the 0.96 plateau, got ${plateau}`)
    // A ~1.7 bar wide-casing target only resolves to one 0.1 bar step (~6 %), so
    // the wide band is the resolution of the engine output, not a wider tolerance.
    assert.ok(wide >= 0.74 && wide <= 0.82, `a 45 mm casing runs ~0.78× tarmac, got ${wide}`)
    assert.ok(wide < plateau - 0.1, `the wide-casing relief is the point: ${plateau} → ${wide}`)

    // The multiplier itself never reaches the dry-tarmac one on a wide casing.
    for (let widthMm = 34; widthMm <= 135; widthMm += 0.5) {
      const coefficient = surfaceMultiplier('cobbles', widthMm)
      assert.ok(
        coefficient <= 0.96 + 1e-9,
        `${widthMm} mm cobbles multiplier must stay at or below 0.96, got ${coefficient}`,
      )
    }
  })

  test('trail / roots relieve a narrow casing and taper to the wide-casing plateau', () => {
    const narrow = surfaceRatio('mtb_trail', wheel(25, 19), 'mtb_trail', 110)
    const rising = surfaceRatio('mtb_trail', wheel(40, 19), 'mtb_trail', 110)
    const wide = surfaceRatio('mtb_trail', wheel(57, 28), 'mtb_xc', 110)

    assert.ok(narrow >= 0.74 && narrow <= 0.79, `a 25 mm casing runs ~0.76× tarmac, got ${narrow}`)
    assert.ok(rising >= 0.81 && rising <= 0.85, `a 40 mm casing is mid-transition, got ${rising}`)
    assert.ok(wide >= 0.84 && wide <= 0.9, `a 57 mm casing keeps ~0.86× tarmac, got ${wide}`)
    assert.ok(narrow < rising, 'a wide casing hits a root less hard than a narrow one')
    assert.ok(wide > narrow + 0.05, `the trail relief must be width-dependent: ${narrow} → ${wide}`)
  })

  test('mud relieves a narrow cyclocross casing far more than a floatation tire', () => {
    const cyclocross = surfaceRatio('mud_snow_sand', wheel(33, 19), 'cyclocross', 75)
    const gravel = surfaceRatio('mud_snow_sand', wheel(45, 25), 'gravel', 75)
    const floatation = surfaceRatio('mud_snow_sand', wheel(114, 80, '26'), 'fat', 90)

    assert.ok(
      cyclocross >= 0.48 && cyclocross <= 0.56,
      `a 33 mm casing runs ~0.52× tarmac, got ${cyclocross}`,
    )
    assert.ok(gravel > cyclocross, `a wider casing keeps more pressure: ${cyclocross} → ${gravel}`)
    assert.ok(
      floatation >= 0.6 && floatation <= 0.7,
      `a floatation casing keeps ~0.65× tarmac, got ${floatation}`,
    )
  })

  test('the relief is spread over the transition and saturates smoothly', () => {
    // Cobblestones: three well-separated points of the 25 → 34 mm rise, at
    // pressures high enough (6.6 → 4.9 bar) for the 0.1 bar output step to be
    // smaller than the difference between them.
    const cobbles = [25, 29, 34].map((widthMm) =>
      surfaceRatio('cobbles', wheel(widthMm, 19), 'city', 110),
    )
    for (let index = 1; index < cobbles.length; index += 1) {
      assert.ok(
        cobbles[index] > cobbles[index - 1],
        `cobbles must rise with the air chamber: ${cobbles[index - 1]} → ${cobbles[index]}`,
      )
    }

    // Trail / roots: the narrow anchor and the mid-transition point once the
    // casing can bridge a root, i.e. the two ends the curve has to separate.
    const trailNarrow = surfaceRatio('mtb_trail', wheel(25, 19), 'mtb_trail', 110)
    const trailMid = surfaceRatio('mtb_trail', wheel(40, 19), 'mtb_trail', 110)
    assert.ok(
      trailMid > trailNarrow,
      `trail must rise with the air chamber: ${trailNarrow} → ${trailMid}`,
    )
    assert.ok(trailMid - trailNarrow >= 0.03, 'the transition carries a visible relief')

    // Above 34 mm the cobblestone curve turns around and falls smoothly to the
    // 0.78 plateau of a wide gravel / MTB casing.
    let previous = surfaceMultiplier('cobbles', 34)
    for (let widthMm = 34.5; widthMm <= 60; widthMm += 0.5) {
      const current = surfaceMultiplier('cobbles', widthMm)
      assert.ok(
        current <= previous + 1e-9,
        `the wide-casing cobbles branch must not rise at ${widthMm} mm`,
      )
      previous = current
    }
    assert.ok(
      Math.abs(surfaceMultiplier('cobbles', 45) - 0.78) < 1e-9,
      'a 45 mm casing sits on the 0.78 wide-casing plateau',
    )
    assert.ok(
      Math.abs(surfaceMultiplier('cobbles', 80) - 0.78) < 1e-9,
      'the plateau holds for even wider casings',
    )
  })
})

describe('v2.1 Step 16: smooth reference rim width curve', () => {
  test('keeps the ETRTO and floatation anchors', () => {
    assert.ok(Math.abs(referenceRimWidthMm(28) - 19) < 1e-6, '19 mm under a 28 mm casing')
    assert.ok(Math.abs(referenceRimWidthMm(40) - 23) < 0.15, '23 mm under a 40 mm casing')
    assert.ok(
      Math.abs(referenceRimWidthMm(114) - 80) < 0.05,
      '80 mm under a 114 mm floatation casing',
    )
    assert.equal(referenceRimWidthMm(10), referenceRimWidthMm(18), 'below 18 mm the curve is flat')
  })

  test('is strictly increasing and continuous from 18 mm to 130 mm', () => {
    let previous = referenceRimWidthMm(18)
    for (let widthMm = 19; widthMm <= 130; widthMm += 1) {
      const current = referenceRimWidthMm(widthMm)
      assert.ok(
        current > previous,
        `${widthMm} mm must claim a wider reference rim than ${widthMm - 1} mm`,
      )
      assert.ok(current - previous < 1.2, `the ${widthMm - 1} → ${widthMm} mm step must stay small`)
      previous = current
    }
  })

  test('has no derivative kink at the 55 mm and 70 mm hand-off edges', () => {
    const slopeBefore = (widthMm: number): number =>
      (referenceRimWidthMm(widthMm) - referenceRimWidthMm(widthMm - 0.01)) / 0.01
    const slopeAfter = (widthMm: number): number =>
      (referenceRimWidthMm(widthMm + 0.01) - referenceRimWidthMm(widthMm)) / 0.01

    for (const widthMm of [55, 60, 70]) {
      const before = slopeBefore(widthMm)
      const after = slopeAfter(widthMm)
      const relativeJump = Math.abs(after - before) / Math.max(before, after)
      assert.ok(
        relativeJump <= 0.05,
        `the slope at ${widthMm} mm must not jump: ${before.toFixed(4)} → ${after.toFixed(4)}`,
      )
    }
  })
})

/** Width sweep of the Step 17 monotonicity guardrail. */
const SWEEP_START_MM = 18
const SWEEP_END_MM = 135
const SWEEP_STEP_MM = 0.5

/**
 * One wheel of the sweep: the rim is its own ETRTO reference width, so
 * `W_eff = W_nom` and the test measures the width law itself instead of a rim
 * correction. Every other input stays at the calibrated neutral.
 */
function sweepWheel(tireWidthMm: number, tubeType: TubeType): WheelSpec {
  return {
    diameter: '700c',
    tireWidthMm,
    tubeType,
    rimInnerWidthMm: referenceRimWidthMm(tireWidthMm),
    casingType: 'standard',
    ...RIM_PROFILE,
  }
}

describe('v2.1 Step 17: strict width monotonicity', () => {
  test('a wider casing never asks for more pressure (tubeless and tubed)', () => {
    for (const tubeType of ['tubeless', 'tubes'] as const) {
      const violations: string[] = []
      let previousWidthMm = SWEEP_START_MM
      let previousBar = run('road', 'dry_asphalt', sweepWheel(previousWidthMm, tubeType)).front.bar

      for (let widthMm = SWEEP_START_MM + SWEEP_STEP_MM; widthMm <= SWEEP_END_MM; widthMm += SWEEP_STEP_MM) {
        const currentBar = run('road', 'dry_asphalt', sweepWheel(widthMm, tubeType)).front.bar
        if (currentBar > previousBar) {
          violations.push(`${previousWidthMm} mm ${previousBar} bar → ${widthMm} mm ${currentBar} bar`)
        }
        previousWidthMm = widthMm
        previousBar = currentBar
      }

      assert.deepEqual(violations, [], `${tubeType}: a wider casing asked for more pressure`)
    }
  })

  test('the tubeless bell still separates a narrow from a wide casing', () => {
    // Monotonicity alone would also be satisfied by a flat curve: the sweep has to
    // keep the 18 → 135 mm relief the bell-shaped discount exists for.
    const narrow = run('road', 'dry_asphalt', sweepWheel(25, 'tubeless')).front.bar
    const gravel = run('road', 'dry_asphalt', sweepWheel(45, 'tubeless')).front.bar
    const wide = run('road', 'dry_asphalt', sweepWheel(120, 'tubeless')).front.bar

    assert.ok(narrow > gravel, `a 45 mm casing must run softer than a 25 mm one: ${narrow} → ${gravel}`)
    assert.ok(gravel > wide, `a 120 mm casing must run softer than a 45 mm one: ${gravel} → ${wide}`)
    assert.ok(narrow - wide >= 3, `the width relief must stay visible: ${narrow} → ${wide}`)
  })
})


