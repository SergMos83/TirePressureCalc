import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  FAT_TIRE_MIN_WIDTH_MM,
  MIN_FAT_PRESSURE_BAR,
  MIN_STANDARD_PRESSURE_BAR,
  calculateTirePressure,
} from '@/core/calculator'
import { getDefaultWheelSpec } from '@/core/defaults'
import {
  TIRE_WIDTH_MAX_INCHES,
  TIRE_WIDTH_MAX_MM,
  TIRE_WIDTH_MIN_MM,
  clampTireWidthMm,
  inchesToTireWidthMm,
  parseTireWidthInput,
} from '@/core/tireWidth'
import type {
  BikeType,
  CalculationInput,
  CasingType,
  LuggageDistribution,
  PressureResult,
  RidingGoal,
  RimMaterial,
  RimType,
  SurfaceType,
  TubeType,
  WheelDiameter,
  WheelSpec,
} from '@/types/calculator'

/**
 * Golden Master suite for the pressure engine (`@/core/calculator`).
 *
 * Runs on Node's built-in test runner — no test framework is added:
 * `npm test` → `node --import ./scripts/register-ts-tests.mjs --test …`.
 *
 * The scenarios are permanent regression guards: every number below was
 * calibrated against SRAM / Silca pressure charts, so a coefficient change that
 * leaves the physically sensible window is caught immediately.
 */

/** Per-wheel overrides on top of the discipline preset. */
interface WheelOverrides {
  diameter?: WheelDiameter
  tireWidthMm?: number
  tubeType?: TubeType
  rimInnerWidthMm?: number
  rimType?: RimType
  rimMaterial?: RimMaterial
  casingType?: CasingType
}

interface SetupOptions {
  bikeType: BikeType
  /** Rider mass in kg (the benchmark convention of the reference curves). */
  riderWeightKg: number
  bikeWeightKg?: number
  gearWeightKg?: number
  surface?: SurfaceType
  luggageDistribution?: LuggageDistribution
  ridingGoal?: RidingGoal
  inflationTempC?: number
  ridingTempC?: number
  /** Front wheel overrides; the rear wheel copies the result unless overridden. */
  frontWheel?: WheelOverrides
  rearWheel?: WheelOverrides
}

/** Discipline preset patched with the scenario-specific values. */
function buildWheelSpec(bikeType: BikeType, overrides: WheelOverrides = {}): WheelSpec {
  const base = getDefaultWheelSpec(bikeType)
  return {
    diameter: overrides.diameter ?? base.diameter,
    tireWidthMm: overrides.tireWidthMm ?? base.tireWidthMm,
    tubeType: overrides.tubeType ?? base.tubeType,
    rimInnerWidthMm: overrides.rimInnerWidthMm ?? base.rimInnerWidthMm,
    rimType: overrides.rimType ?? base.rimType,
    rimMaterial: overrides.rimMaterial ?? base.rimMaterial,
    casingType: overrides.casingType ?? base.casingType,
  }
}

function buildInput(options: SetupOptions): CalculationInput {
  const frontWheel = buildWheelSpec(options.bikeType, options.frontWheel)
  const rearWheel =
    options.rearWheel === undefined
      ? frontWheel
      : buildWheelSpec(options.bikeType, options.rearWheel)

  return {
    riderWeightKg: options.riderWeightKg,
    gearWeightKg: options.gearWeightKg ?? 0,
    bike: {
      bikeType: options.bikeType,
      bikeWeightKg: options.bikeWeightKg ?? 0,
      frontWheel,
      rearWheel,
    },
    surface: options.surface ?? 'tarmac',
    luggageDistribution: options.luggageDistribution,
    ridingGoal: options.ridingGoal ?? 'balance',
    inflationTempC: options.inflationTempC,
    ridingTempC: options.ridingTempC,
  }
}

function calculate(options: SetupOptions): PressureResult {
  return calculateTirePressure(buildInput(options))
}

function expectBetween(value: number, min: number, max: number, label: string): void {
  assert.ok(
    value >= min && value <= max,
    `${label}: expected ${min}–${max} bar, received ${value} bar`,
  )
}

describe('Golden Master: pressure scenarios', () => {
  test('1. Road 28 mm, 85 kg, tarmac, tubes, 700c', () => {
    const result = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'tarmac',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter: '700c' },
    })

    expectBetween(result.front.bar, 5.1, 5.5, 'front')
    expectBetween(result.rear.bar, 5.5, 5.9, 'rear')
    assert.ok(result.rear.bar >= result.front.bar, 'rear must carry at least the front pressure')
  })

  test('2. Gravel 40 mm, 85 kg, tubeless, 700c (light and rough gravel)', () => {
    const surfaces: readonly SurfaceType[] = ['gravel_light', 'gravel_rough']

    for (const surface of surfaces) {
      const result = calculate({
        bikeType: 'gravel',
        riderWeightKg: 85,
        surface,
        frontWheel: { tireWidthMm: 40, tubeType: 'tubeless', diameter: '700c' },
      })

      expectBetween(result.front.bar, 2.0, 2.4, `${surface} front`)
      expectBetween(result.rear.bar, 2.3, 2.7, `${surface} rear`)
    }
  })

  test('3. Adventure gravel vs MTB XC parity (55 mm, 93 kg, tarmac, tubeless, 29")', () => {
    const wheel: WheelOverrides = {
      tireWidthMm: 55,
      tubeType: 'tubeless',
      diameter: '29',
      rimInnerWidthMm: 25,
    }
    const gravel = calculate({
      bikeType: 'gravel',
      riderWeightKg: 93,
      surface: 'tarmac',
      frontWheel: wheel,
    })
    const mtbXc = calculate({
      bikeType: 'mtb_xc',
      riderWeightKg: 93,
      surface: 'tarmac',
      frontWheel: wheel,
    })

    for (const result of [gravel, mtbXc]) {
      expectBetween(result.front.bar, 1.6, 1.9, 'front')
      expectBetween(result.rear.bar, 1.8, 2.1, 'rear')
    }

    // Tire and rim define the baseline pressure; the frame only splits the weight.
    assert.deepEqual(mtbXc.front, gravel.front)
    assert.deepEqual(mtbXc.rear, gravel.rear)
  })

  test('4. Wide gravel 57 mm on dirt: balance vs comfort (93 kg, tubeless)', () => {
    const wheel: WheelOverrides = { tireWidthMm: 57, tubeType: 'tubeless', rimInnerWidthMm: 24 }
    const balance = calculate({
      bikeType: 'gravel',
      riderWeightKg: 93,
      surface: 'gravel_rough',
      frontWheel: wheel,
    })
    const comfort = calculate({
      bikeType: 'gravel',
      riderWeightKg: 93,
      surface: 'gravel_rough',
      ridingGoal: 'comfort',
      frontWheel: wheel,
    })

    expectBetween(balance.front.bar, 1.3, 1.6, 'balance front')
    expectBetween(balance.rear.bar, 1.3, 1.6, 'balance rear')
    assert.ok(comfort.front.bar < balance.front.bar, 'comfort must lower the front pressure')
    assert.ok(comfort.rear.bar < balance.rear.bar, 'comfort must lower the rear pressure')
    assert.ok(
      (comfort.comfortWattDelta ?? 0) > 0,
      'comfort mode must report the extra rolling watts',
    )
    assert.equal(balance.comfortWattDelta ?? 0, 0, 'balance mode costs no extra watts')
  })

  test('5. Lightweight rider guardrail (58 kg + 9 kg, 57 mm gravel, tubeless)', () => {
    const buildSetup = (riderWeightKg: number): SetupOptions => ({
      bikeType: 'gravel',
      riderWeightKg,
      bikeWeightKg: 9,
      surface: 'gravel',
      frontWheel: { tireWidthMm: 57, tubeType: 'tubeless', rimInnerWidthMm: 24 },
    })

    const result = calculate(buildSetup(58))
    assert.ok(
      result.front.bar >= MIN_STANDARD_PRESSURE_BAR,
      `front must stay at or above ${MIN_STANDARD_PRESSURE_BAR} bar, received ${result.front.bar}`,
    )
    assert.ok(
      result.rear.bar >= MIN_STANDARD_PRESSURE_BAR,
      `rear must stay at or above ${MIN_STANDARD_PRESSURE_BAR} bar, received ${result.rear.bar}`,
    )
    assert.ok(
      result.front.bar <= 1.3,
      `the light-rider setup must sit near the floor, received ${result.front.bar}`,
    )

    // Proven to be a clamp, not a coincidence: the lightest rider hits the floor.
    const lightest = calculate(buildSetup(30))
    assert.equal(lightest.front.bar, MIN_STANDARD_PRESSURE_BAR)
    assert.ok(MIN_FAT_PRESSURE_BAR < MIN_STANDARD_PRESSURE_BAR)
    assert.ok(FAT_TIRE_MIN_WIDTH_MM > 57, 'a 57 mm tire is not a floatation tire')
  })

  test('6. High-TPI race casing vs reinforced casing on wide gravel (55 mm)', () => {
    const wheel = (casingType: CasingType): WheelOverrides => ({
      tireWidthMm: 55,
      tubeType: 'tubeless',
      rimInnerWidthMm: 25,
      casingType,
    })
    const buildCasingSetup = (casingType: CasingType): SetupOptions => ({
      bikeType: 'gravel',
      riderWeightKg: 93,
      surface: 'tarmac',
      frontWheel: wheel(casingType),
      rearWheel: wheel(casingType),
    })

    const race = calculate(buildCasingSetup('race'))
    const reinforced = calculate(buildCasingSetup('reinforced'))
    const ratio = race.front.bar / reinforced.front.bar

    assert.ok(race.front.bar > reinforced.front.bar, 'a race casing needs more pressure')
    assert.ok(race.rear.bar > reinforced.rear.bar, 'a race casing needs more rear pressure too')
    assert.ok(ratio >= 1.04 && ratio <= 1.11, `race/reinforced ratio must be ~5–8 %, got ${ratio}`)
  })

  test('7. Fatbike 120 mm / 4.8", 95 kg, snow & sand, tubeless, 26"', () => {
    const result = calculate({
      bikeType: 'fat',
      riderWeightKg: 95,
      surface: 'snow_sand',
      frontWheel: { tireWidthMm: 120, tubeType: 'tubeless', diameter: '26' },
    })

    expectBetween(result.front.bar, 0.35, 0.65, 'front')
    expectBetween(result.rear.bar, 0.35, 0.65, 'rear')
    // Floatation tires are exempt from the 1.1 bar standard guardrail.
    assert.ok(result.front.bar < MIN_STANDARD_PRESSURE_BAR)
    assert.ok(result.front.bar >= MIN_FAT_PRESSURE_BAR)
  })

  test('8. BMX race (44 mm, 20") vs BMX park (60 mm, 20")', () => {
    const buildBmx = (bikeType: 'bmx_race' | 'bmx_park', tireWidthMm: number): SetupOptions => ({
      bikeType,
      riderWeightKg: 85,
      surface: 'tarmac',
      frontWheel: { tireWidthMm, diameter: '20', tubeType: 'tubes' },
    })

    const race = calculate(buildBmx('bmx_race', 44))
    const park = calculate(buildBmx('bmx_park', 60))

    expectBetween(race.front.bar, 4.6, 5.5, 'bmx_race front')
    expectBetween(park.front.bar, 3.3, 4.2, 'bmx_park front')
    assert.ok(race.front.bar > park.front.bar, 'the narrow race slick runs harder')
  })

  test('9. Heavy touring: rear rack vs bikepacking (110 + 15 + 30 kg, 45 mm)', () => {
    const buildTouring = (luggageDistribution: LuggageDistribution): SetupOptions => ({
      bikeType: 'touring',
      riderWeightKg: 110,
      bikeWeightKg: 15,
      gearWeightKg: 30,
      surface: 'tarmac',
      luggageDistribution,
      frontWheel: { tireWidthMm: 45, tubeType: 'tubes' },
    })

    const rearRack = calculate(buildTouring('rear_rack'))
    const bikepacking = calculate(buildTouring('bikepacking'))

    assert.ok(rearRack.rear.bar > bikepacking.rear.bar, 'a rear rack loads the rear wheel more')
    assert.ok(rearRack.front.bar < bikepacking.front.bar, 'a rear rack unloads the front wheel')
  })

  test('10. Cargo bike (90 + 35 + 50 kg, 20"): front cargo dominates', () => {
    const result = calculate({
      bikeType: 'cargo',
      riderWeightKg: 90,
      bikeWeightKg: 35,
      gearWeightKg: 50,
      surface: 'tarmac',
      luggageDistribution: 'front_cargo',
      frontWheel: { tireWidthMm: 55, diameter: '20' },
    })

    assert.ok(result.front.bar > result.rear.bar, 'the front platform carries the cargo')
    assert.ok(result.front.bar < 5, `front stays below 5 bar, received ${result.front.bar}`)
  })

  test('11. ETRTO hookless safety limit clamps at 5.0 bar', () => {
    const result = calculate({
      bikeType: 'road',
      riderWeightKg: 110,
      bikeWeightKg: 9,
      surface: 'tarmac',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes', rimType: 'hookless' },
    })

    assert.equal(result.front.bar, 5)
    assert.equal(result.rear.bar, 5)
    assert.equal(result.frontHooklessLimited, true)
    assert.equal(result.rearHooklessLimited, true)
    assert.ok(result.front.psi <= 73, `5.0 bar is at most 73 psi, received ${result.front.psi}`)
    assert.ok((result.frontInflationBar ?? 0) <= 5, 'the inflation advice is capped as well')
  })

  test('12. Cold weather compensation (+20 °C indoor → -15 °C outdoor)', () => {
    const result = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'tarmac',
      inflationTempC: 20,
      ridingTempC: -15,
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
    })

    assert.equal(result.hasSignificantTempDiff, true)
    assert.ok((result.frontInflationBar ?? 0) > result.front.bar)
    assert.ok((result.rearInflationBar ?? 0) > result.rear.bar)
    assert.ok((result.frontInflationPsi ?? 0) > result.front.psi)

    const neutral = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'tarmac',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
    })
    assert.equal(neutral.hasSignificantTempDiff, false)
    assert.equal(neutral.frontInflationBar, neutral.front.bar)
  })

  test('13. Physics monotonicity laws', () => {
    const road = (riderWeightKg: number): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg,
        surface: 'tarmac',
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
      })

    assert.ok(road(100).front.bar > road(85).front.bar, 'more rider weight → more front pressure')
    assert.ok(road(100).rear.bar > road(85).rear.bar, 'more rider weight → more rear pressure')

    const gravel = (tubeType: TubeType): PressureResult =>
      calculate({
        bikeType: 'gravel',
        riderWeightKg: 85,
        surface: 'gravel',
        frontWheel: { tireWidthMm: 40, tubeType },
      })

    const tubes = gravel('tubes')
    const tubeless = gravel('tubeless')
    const insert = gravel('tubeless_insert')
    assert.ok(tubes.front.bar > tubeless.front.bar, 'tubeless runs softer than tubes')
    assert.ok(tubeless.front.bar > insert.front.bar, 'an insert runs softer than plain tubeless')
    assert.ok(tubes.rear.bar > tubeless.rear.bar)
    assert.ok(tubeless.rear.bar > insert.rear.bar)

    const rim = (rimMaterial: RimMaterial): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg: 85,
        surface: 'tarmac',
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', rimMaterial },
      })

    assert.ok(rim('carbon').front.bar < rim('alloy').front.bar, 'carbon rims run softer')
  })
})

describe('Tire width bounds', () => {
  test('14. Adventure-gravel widths (50–65 mm / 2.0"–2.5") pass through unclamped', () => {
    assert.equal(TIRE_WIDTH_MIN_MM, 18)
    assert.equal(TIRE_WIDTH_MAX_MM, 135)

    for (const widthMm of [50, 55, 57, 60, 65]) {
      assert.equal(clampTireWidthMm(widthMm), widthMm, `${widthMm} mm must not be clamped`)
      assert.equal(parseTireWidthInput(String(widthMm), 'mm', 0), widthMm)
    }

    for (const inches of ['2.0', '2.25', '2.5']) {
      const widthMm = parseTireWidthInput(inches, 'in', 0)
      assert.ok(widthMm >= 50 && widthMm <= 64, `${inches} in became ${widthMm} mm`)
    }

    assert.equal(clampTireWidthMm(TIRE_WIDTH_MAX_MM + 5), TIRE_WIDTH_MAX_MM)
    assert.equal(clampTireWidthMm(TIRE_WIDTH_MIN_MM - 1), TIRE_WIDTH_MIN_MM)
    assert.ok(inchesToTireWidthMm(TIRE_WIDTH_MAX_INCHES) <= TIRE_WIDTH_MAX_MM)
    assert.ok(parseTireWidthInput('4.8', 'in', 0) >= 120, 'fat-bike widths still fit')

    // A 65 mm tire calculates normally instead of being clamped to 45–50 mm.
    const result = calculate({
      bikeType: 'gravel',
      riderWeightKg: 85,
      surface: 'gravel',
      frontWheel: { tireWidthMm: 65, tubeType: 'tubeless' },
    })
    assert.ok(result.front.bar >= MIN_STANDARD_PRESSURE_BAR)
  })
})
