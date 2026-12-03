import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  FAT_TIRE_MIN_WIDTH_MM,
  MIN_FAT_PRESSURE_BAR,
  MIN_PLUS_PRESSURE_BAR,
  MIN_STANDARD_PRESSURE_BAR,
  PLUS_TIRE_MIN_WIDTH_MM,
  calculateTirePressure,
  disciplineImpactFactor,
  effectiveMaximumPressureBar,
  maximumPressureBar,
  minimumPressureBar,
  wheelDiameterFactor,
} from '@/core/calculator'
import {
  WHEEL_DIAMETER_OPTIONS,
  getDefaultWheelSpec,
  getTireWidthForWheelDiameter,
} from '@/core/defaults'
import { applyBikeType, applyModeSwitch, applyWheelDiameter } from '@/core/inputState'
import { CALCULATION_SIGNATURE, formatCalculationSummary } from '@/core/shareSummary'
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
  MtbSuspension,
  PressureResult,
  RidePriority,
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
 * The v1.0 engine calibrated its width term with the piecewise-anchored
 * `WIDTH_CURVE_ANCHORS` table and its disciplines with `BIKE_TYPE_COEFFICIENTS`.
 * v2.0 Step 2 replaced both with the continuous torus-volume contact-patch law
 * (`CONTACT_PATCH_COEFFICIENT_BAR × L^0.68 / G(W_eff) × (622/BSD)^β(W)`), and
 * v2.0 Step 15 removed the per-discipline pressure factors again: the discipline
 * only sets the static axle split, the width/BSD/tubeless curves carry the rest.
 * against the 14 verified charts of `@/core/referenceDataset`
 * (SILCA / SRAM AXS / Wolf Tooth / Frank Berto plus the BMX and cargo class
 * ratings, MAE 0.04 bar, 14/14 inside the chart tolerances).
 *
 * The 23 scenarios below pin the result of every width class (road ≤30 mm,
 * gravel 30–60 mm, MTB up to 3.5", city, BMX, cargo, folding, fat) together with
 * the safety envelope: floors, per-width capacities, the 5.0 bar hookless cap,
 * the discipline windows, temperature compensation and the ride priorities.
 * Bands that v1.0 had pinned to its anchor table were re-bracketed around the
 * calibrated torus values; every relational and guardrail assertion is unchanged.
 */

/**
 * One rounding step of the engine's bar output (1 decimal).
 *
 * Two disciplines whose calibrated factors differ by less than ~2 % can land on
 * either side of a rounding step, so a relational assertion allows this much slack.
 */
const MTB_LADDER_ROUNDING_STEP_BAR = 0.1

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
  /** Pro-mode ride priority — the engine forces `'balance'` outside Pro mode. */
  ridePriority?: RidePriority
  isProMode?: boolean
  inflationTempC?: number
  ridingTempC?: number
  /**
   * MTB frame type. `undefined` leaves the field alone, i.e. the engine applies
   * no hardtail correction and the output is the calibrated full-suspension
   * baseline (see `mtbSuspension.test.ts` for the hardtail branch).
   */
  mtbSuspension?: MtbSuspension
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
    surface: options.surface ?? 'dry_asphalt',
    luggageDistribution: options.luggageDistribution,
    isProMode: options.isProMode ?? false,
    ridePriority: options.ridePriority ?? 'balance',
    inflationTempC: options.inflationTempC,
    ridingTempC: options.ridingTempC,
    mtbSuspension: options.mtbSuspension,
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

describe('Golden Master: multi-range pressure calibration', () => {
  test('1. Road 25 mm, 85 kg, dry asphalt, tubes, 700c', () => {
    const result = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 25, tubeType: 'tubes', diameter: '700c' },
    })

    expectBetween(result.front.bar, 5.8, 6.3, 'front')
    expectBetween(result.rear.bar, 6.2, 6.8, 'rear')
    assert.ok(result.rear.bar > result.front.bar, 'the rear wheel carries more load')
  })

  test('2. Road 28 mm, 85 kg, dry asphalt, tubes, 700c', () => {
    const result = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter: '700c' },
    })

    expectBetween(result.front.bar, 5.1, 5.5, 'front')
    expectBetween(result.rear.bar, 5.5, 5.9, 'rear')
  })

  test('3. Gravel 40 mm, 85 kg, light gravel, tubeless, 700c', () => {
    const result = calculate({
      bikeType: 'gravel',
      riderWeightKg: 85,
      surface: 'gravel_light',
      frontWheel: { tireWidthMm: 40, tubeType: 'tubeless', diameter: '700c' },
    })

    expectBetween(result.front.bar, 2.1, 2.4, 'front')
    expectBetween(result.rear.bar, 2.4, 2.7, 'rear')
  })

  test('4. Gravel 47 mm, 72.5 kg, tubeless: dry asphalt vs rough gravel', () => {
    const buildSetup = (surface: SurfaceType): SetupOptions => ({
      bikeType: 'gravel',
      riderWeightKg: 72.5,
      surface,
      frontWheel: { tireWidthMm: 47, tubeType: 'tubeless', diameter: '700c' },
    })

    const asphalt = calculate(buildSetup('dry_asphalt'))
    expectBetween(asphalt.front.bar, 2.0, 2.3, 'asphalt front')
    expectBetween(asphalt.rear.bar, 2.2, 2.5, 'asphalt rear')

    // The 47 mm chamber is the one the old single power law collapsed to ~1.1 bar.
    const rough = calculate(buildSetup('gravel_rough'))
    expectBetween(rough.front.bar, 1.6, 1.9, 'rough front')
    expectBetween(rough.rear.bar, 1.8, 2.1, 'rough rear')
    assert.ok(rough.front.bar > MIN_STANDARD_PRESSURE_BAR, '47 mm must not sit on the floor')
  })

  test('5. Gravel vs MTB XC on the same 55 mm tire (93 kg, tubeless, 29"): XC rides firmer', () => {
    const wheel: WheelOverrides = {
      tireWidthMm: 55,
      tubeType: 'tubeless',
      diameter: '29',
      rimInnerWidthMm: 25,
    }
    const run = (
      bikeType: BikeType,
      surface: SurfaceType,
      mtbSuspension?: MtbSuspension,
    ): PressureResult =>
      calculate({ bikeType, riderWeightKg: 93, surface, mtbSuspension, frontWheel: wheel })

    const gravelAsphalt = run('gravel', 'dry_asphalt')
    const gravelRough = run('gravel', 'gravel_rough')
    expectBetween(gravelAsphalt.front.bar, 1.95, 2.2, 'gravel asphalt front')
    expectBetween(gravelAsphalt.rear.bar, 2.15, 2.4, 'gravel asphalt rear')
    expectBetween(gravelRough.front.bar, 1.6, 1.8, 'gravel rough front')
    expectBetween(gravelRough.rear.bar, 1.8, 2.0, 'gravel rough rear')

    // Step 12: XC and gravel now differ by ~4 % (0.98 vs 0.94) on the very same
    // tire + rim combination instead of diverging by 8 % by frame label alone.
    // v2.0 Step 3 models the frame type too, so the XC runs are the hardtail the
    // discipline ships with (+6 % rear load, +0.015 front share).
    const xcAsphalt = run('mtb_xc', 'dry_asphalt', 'hardtail')
    const xcRough = run('mtb_xc', 'gravel_rough', 'hardtail')
    expectBetween(xcAsphalt.front.bar, 2.05, 2.3, 'xc asphalt front')
    expectBetween(xcAsphalt.rear.bar, 2.25, 2.5, 'xc asphalt rear')
    expectBetween(xcRough.front.bar, 1.7, 1.9, 'xc rough front')
    expectBetween(xcRough.rear.bar, 1.9, 2.1, 'xc rough rear')

    // Tire + rim still define the baseline: the frame label only moves the axle
    // split now, so the two disciplines can land on the same rounding step.
    assert.ok(xcAsphalt.front.bar >= gravelAsphalt.front.bar, 'XC never rides softer than gravel')
    assert.ok(xcRough.rear.bar > gravelRough.rear.bar, 'and firmer on rough ground too')
    assert.ok(xcAsphalt.rear.bar > xcAsphalt.front.bar, 'the rear wheel carries more load')

    // Step 12 parity: the discipline label must not swing a wide casing by >10 %.
    const parityRatio = xcAsphalt.front.bar / gravelAsphalt.front.bar
    assert.ok(
      parityRatio <= 1.1,
      `gravel and XC must stay within 10 % on the same 55 mm tire, got ${parityRatio}`,
    )
  })

  test('6. Standard MTB (XC) 61 mm / 2.4", 83 kg (71.5 + 9.5 + 2), tubeless, 29"', () => {
    const buildSetup = (surface: SurfaceType, bikeType: BikeType = 'mtb_xc'): SetupOptions => ({
      bikeType,
      riderWeightKg: 71.5,
      bikeWeightKg: 9.5,
      gearWeightKg: 2,
      surface,
      frontWheel: { tireWidthMm: 61, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
    })

    // Everyday forest / dirt path: brisk, supportive XC pressures (1.3–1.55 / 1.5–1.75).
    const dirt = calculate(buildSetup('gravel_light'))
    expectBetween(dirt.front.bar, 1.3, 1.55, 'dirt front')
    expectBetween(dirt.rear.bar, 1.5, 1.75, 'dirt rear')

    // Loose / coarse gravel of the same casing sits one step below the hardpack one.
    const loose = calculate(buildSetup('gravel_rough'))
    expectBetween(loose.front.bar, 1.25, 1.45, 'loose gravel front')
    expectBetween(loose.rear.bar, 1.4, 1.65, 'loose gravel rear')

    const asphalt = calculate(buildSetup('dry_asphalt'))
    expectBetween(asphalt.front.bar, 1.5, 1.75, 'asphalt front')
    expectBetween(asphalt.rear.bar, 1.7, 1.95, 'asphalt rear')

    // Rough/trail riding still drops the pressure, but no longer onto the floor.
    const rough = calculate(buildSetup('mtb_trail'))
    expectBetween(rough.front.bar, 1.2, 1.45, 'rough front')
    expectBetween(rough.rear.bar, 1.4, 1.65, 'rough rear')
    assert.ok(
      rough.front.bar > MIN_STANDARD_PRESSURE_BAR,
      'a 61 mm trail casing must not hit the 1.1 bar floor',
    )

    assert.ok(dirt.rear.bar > dirt.front.bar, 'the front/rear delta stays clear')
    // Hardpack dirt (0.88) is still firmer than a trail (0.86) and than loose
    // gravel (0.82), though a single 0.1 bar rounding step can tie the two wide
    // casings.
    assert.ok(
      dirt.front.bar >= rough.front.bar,
      'an XC rider on a dirt path is never softer than on trail',
    )
    assert.ok(
      dirt.front.bar >= loose.front.bar,
      `hardpack dirt stays firmer than loose gravel: ${dirt.front.bar} vs ${loose.front.bar}`,
    )

    // Pro presets stay available with proportionally lower pressure. The ladder
    // compares the frame each discipline actually ships with: the hardtail XC (its
    // rigid rear triangle is modelled as a penalty, which costs it ~2 %) against the
    // full-suspension trail / enduro / DH bikes. XC and trail therefore tie within
    // one 0.1 bar rounding step, while enduro and DH stay strictly softer.
    const ladder = (['mtb_xc', 'mtb_trail', 'mtb_enduro', 'mtb_dh'] as BikeType[]).map(
      (bikeType) =>
        calculate({
          ...buildSetup('mtb_trail', bikeType),
          mtbSuspension: bikeType === 'mtb_xc' ? 'hardtail' : 'full_suspension',
        }),
    )
    assert.ok(
      ladder[0].front.bar + MTB_LADDER_ROUNDING_STEP_BAR >= ladder[1].front.bar,
      `the hardtail XC must stay within a rounding step of the trail bike: ` +
        `${ladder[0].front.bar} vs ${ladder[1].front.bar}`,
    )
    for (let index = 2; index < ladder.length; index += 1) {
      assert.ok(
        ladder[index - 1].front.bar >= ladder[index].front.bar,
        `the MTB ladder must not rise: ${ladder[index - 1].front.bar} → ${ladder[index].front.bar}`,
      )
    }
    // A 0.1 bar output step is ~8 % of the ~1.3 bar these wide casings run at,
    // which can tie two neighbours of the ladder; the finer psi resolution of the
    // same targets keeps the ordering meaningful instead of weakening it to `>=`.
    assert.ok(
      ladder[0].front.psi > ladder[ladder.length - 1].front.psi,
      `XC sits at the top of the MTB ladder and DH at the bottom: ` +
        `${ladder.map((result) => result.front.psi).join(' → ')} psi`,
    )
  })

  test('7. MTB plus 3.5" (89 mm), 85 kg, trail, tubeless, 27.5"', () => {
    const result = calculate({
      bikeType: 'mtb_trail',
      riderWeightKg: 85,
      surface: 'mtb_trail',
      frontWheel: { tireWidthMm: 89, tubeType: 'tubeless', diameter: '27.5', rimInnerWidthMm: 30 },
    })

    // v2.0: the continuous `1 / width` air-chamber law gives a 3.5" casing
    // 1.2 / 1.3 bar on a trail instead of the 0.8 / 1.0 bar the v1.0 anchor
    // table dropped it to (its 76–87 mm anchors collapsed too fast).
    expectBetween(result.front.bar, 1.0, 1.4, 'front')
    expectBetween(result.rear.bar, 1.0, 1.4, 'rear')
    assert.ok(result.front.bar >= MIN_PLUS_PRESSURE_BAR, 'stays above the plus guardrail')

    // The floatation casing still runs clearly softer than a 61 mm trail casing
    // under the same rider: the air chamber, not a width anchor, sets the drop.
    const trail61 = calculate({
      bikeType: 'mtb_trail',
      riderWeightKg: 85,
      surface: 'mtb_trail',
      frontWheel: { tireWidthMm: 61, tubeType: 'tubeless', diameter: '27.5', rimInnerWidthMm: 30 },
    })
    assert.ok(
      result.front.bar < trail61.front.bar,
      `the 3.5" casing (${result.front.bar}) must run softer than 61 mm (${trail61.front.bar})`,
    )

    // Plus tier: the standard floor would over-inflate a light rider here.
    const lightPlus = calculate({
      bikeType: 'mtb_trail',
      riderWeightKg: 40,
      bikeWeightKg: 9,
      surface: 'mtb_trail',
      frontWheel: { tireWidthMm: 70, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
    })
    expectBetween(lightPlus.front.bar, MIN_PLUS_PRESSURE_BAR, 1.05, 'light plus front')
    assert.ok(
      lightPlus.front.bar < MIN_STANDARD_PRESSURE_BAR,
      'a plus casing is never pushed up to the 1.1 bar standard floor',
    )
    const lightestPlus = calculate({
      bikeType: 'mtb_trail',
      riderWeightKg: 30,
      bikeWeightKg: 5,
      surface: 'mtb_trail',
      frontWheel: { tireWidthMm: 70, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
    })
    assert.equal(lightestPlus.front.bar, MIN_PLUS_PRESSURE_BAR, 'the plus floor holds the lightest rider')
    assert.equal(minimumPressureBar(70), MIN_PLUS_PRESSURE_BAR)
    assert.equal(minimumPressureBar(PLUS_TIRE_MIN_WIDTH_MM - 1), MIN_STANDARD_PRESSURE_BAR)
    assert.equal(minimumPressureBar(FAT_TIRE_MIN_WIDTH_MM), MIN_FAT_PRESSURE_BAR)
  })

  test('8. City narrow (32 mm) vs city balloon (55 mm), 85 kg, dry asphalt, tubes', () => {
    const city = (tireWidthMm: number): PressureResult =>
      calculate({
        bikeType: 'city',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        frontWheel: { tireWidthMm, tubeType: 'tubes', diameter: '700c', rimInnerWidthMm: 19 },
      })

    const narrow = city(32)
    expectBetween(narrow.front.bar, 4.2, 4.8, 'city 32 mm front')
    assert.ok(narrow.rear.bar > narrow.front.bar, 'the upright city position loads the rear')

    // The rest of the commuter window (28–35 mm) stays inside the same band.
    expectBetween(city(35).front.bar, 3.4, 4.2, 'city 35 mm front')

    const balloon = city(55)
    expectBetween(balloon.front.bar, 2.0, 2.6, 'city 55 mm front')
    assert.ok(balloon.front.bar < narrow.front.bar, 'width, not discipline, drives the pressure')
  })

  test('9. Lightweight rider on the XC baseline vs the 1.1 bar guardrail (61 mm, tubeless)', () => {
    const buildSetup = (riderWeightKg: number): SetupOptions => ({
      bikeType: 'mtb_xc',
      riderWeightKg,
      bikeWeightKg: 9,
      surface: 'gravel_light',
      frontWheel: { tireWidthMm: 61, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
    })

    // The XC baseline keeps a 58 kg rider on a usable, above-floor pressure.
    const light = calculate(buildSetup(58))
    expectBetween(light.front.bar, 1.2, 1.5, 'light xc front')
    expectBetween(light.rear.bar, 1.3, 1.6, 'light xc rear')
    assert.ok(
      light.front.bar > MIN_STANDARD_PRESSURE_BAR,
      'the XC baseline clears the 1.1 bar floor at 58 kg',
    )

    // The guardrail itself is unchanged: the lightest rider still clamps at 1.1.
    const lightest = calculate(buildSetup(30))
    assert.equal(lightest.front.bar, MIN_STANDARD_PRESSURE_BAR)
    assert.equal(lightest.rear.bar, MIN_STANDARD_PRESSURE_BAR)
  })

  test('10. High-TPI race casing vs reinforced casing on 55 mm gravel', () => {
    const buildCasingSetup = (casingType: CasingType): SetupOptions => ({
      bikeType: 'gravel',
      riderWeightKg: 93,
      surface: 'dry_asphalt',
      frontWheel: {
        tireWidthMm: 55,
        tubeType: 'tubeless',
        rimInnerWidthMm: 25,
        casingType,
      },
    })

    const race = calculate(buildCasingSetup('race'))
    const reinforced = calculate(buildCasingSetup('reinforced'))
    const frontRatio = race.front.bar / reinforced.front.bar
    const rearRatio = race.rear.bar / reinforced.rear.bar

    assert.ok(race.front.bar > reinforced.front.bar, 'a race casing needs more pressure')
    assert.ok(race.rear.bar > reinforced.rear.bar, 'a race casing needs more rear pressure too')
    // 1.04 / 0.96 = +8.3 % in the model; one 0.1 bar rounding step widens the band a little.
    assert.ok(frontRatio >= 1.04 && frontRatio <= 1.13, `front ratio must be ~5–8 %, got ${frontRatio}`)
    assert.ok(rearRatio >= 1.04 && rearRatio <= 1.13, `rear ratio must be ~5–8 %, got ${rearRatio}`)
  })

  test('11. Fatbike 120 mm / 4.8", 95 kg, mud / snow / sand, tubeless, 26"', () => {
    const result = calculate({
      bikeType: 'fat',
      riderWeightKg: 95,
      surface: 'mud_snow_sand',
      frontWheel: { tireWidthMm: 120, tubeType: 'tubeless', diameter: '26' },
    })

    expectBetween(result.front.bar, 0.4, 0.65, 'front')
    expectBetween(result.rear.bar, 0.4, 0.65, 'rear')
    assert.ok(result.front.bar < MIN_STANDARD_PRESSURE_BAR, 'floatation tires are exempt from 1.1 bar')
    assert.ok(result.rear.bar < MIN_PLUS_PRESSURE_BAR, 'a fat tire is exempt from the plus floor too')

    // Floatation tier: a light rider on a snow setup bottoms out at 0.30 bar.
    const lightFat = calculate({
      bikeType: 'fat',
      riderWeightKg: 60,
      surface: 'mud_snow_sand',
      frontWheel: { tireWidthMm: 120, tubeType: 'tubeless', diameter: '26' },
    })
    expectBetween(lightFat.front.bar, MIN_FAT_PRESSURE_BAR, 0.35, 'light fat front')
    const lightestFat = calculate({
      bikeType: 'fat',
      riderWeightKg: 45,
      surface: 'mud_snow_sand',
      frontWheel: { tireWidthMm: 120, tubeType: 'tubeless', diameter: '26' },
    })
    assert.equal(lightestFat.front.bar, MIN_FAT_PRESSURE_BAR, 'the floatation floor holds')
    assert.ok(MIN_FAT_PRESSURE_BAR < MIN_PLUS_PRESSURE_BAR)
    assert.ok(MIN_PLUS_PRESSURE_BAR < MIN_STANDARD_PRESSURE_BAR)
    assert.equal(FAT_TIRE_MIN_WIDTH_MM, 85)
    assert.equal(PLUS_TIRE_MIN_WIDTH_MM, 65)
  })

  test('12. BMX race (44 mm, 20") vs BMX park (60 mm, 20"): landing impact & 7.5 bar window', () => {
    const buildBmx = (bikeType: 'bmx_race' | 'bmx_park', tireWidthMm: number): SetupOptions => ({
      bikeType,
      riderWeightKg: 85,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm, diameter: '20', tubeType: 'tubes' },
    })

    const race = calculate(buildBmx('bmx_race', 44))
    const park = calculate(buildBmx('bmx_park', 60))

    // Step 16: the landing-impact multiplier of the jump disciplines (1.35 race,
    // 1.30 park) puts the 20" casings on the pressures a BMX rider actually runs
    // (4.5–5.5 bar on a 44 mm race slick) instead of the plain axle-load result.
    expectBetween(race.front.bar, 4.4, 5.2, 'bmx_race front')
    expectBetween(race.rear.bar, 4.6, 5.4, 'bmx_race rear')
    expectBetween(park.front.bar, 2.4, 3.2, 'bmx_park front')
    expectBetween(park.rear.bar, 2.4, 3.4, 'bmx_park rear')
    assert.ok(race.front.bar > park.front.bar, 'the narrow race slick runs harder')
    assert.ok(race.rear.bar > park.rear.bar, 'and so does its rear wheel')
    assert.ok(disciplineImpactFactor('bmx_race') > disciplineImpactFactor('bmx_park'))

    // The 7.5 bar window replaces the width capacity and neither wheel clamps.
    assert.equal(effectiveMaximumPressureBar('bmx_race', buildWheelSpec('bmx_race')), 7.5)
    assert.equal(effectiveMaximumPressureBar('bmx_park', buildWheelSpec('bmx_park')), 7.5)
    for (const result of [race, park]) {
      assert.ok(result.front.bar <= 7.5, 'the front stays inside the BMX window')
      assert.ok(result.rear.bar <= 7.5, 'the rear stays inside the BMX window')
      assert.equal(result.frontMaxWidthCeilingApplied, false)
      assert.equal(result.rearMaxWidthCeilingApplied, false)
    }

    // A light BMX rider still keeps the casing firm enough for a landing: with the
    // impact multiplier the 30 kg clamp calculates ~2.5 bar, i.e. just above the
    // 2.4 bar floor instead of exactly on it.
    assert.equal(minimumPressureBar(44, 'bmx_race'), 2.4)
    assert.equal(minimumPressureBar(60, 'bmx_park'), 2.4)
    const light = calculate({ ...buildBmx('bmx_race', 44), riderWeightKg: 30 })
    expectBetween(light.front.bar, 2.4, 2.6, 'light bmx_race front')
    expectBetween(light.rear.bar, 2.4, 2.6, 'light bmx_race rear')
    assert.ok(
      light.front.bar >= minimumPressureBar(44, 'bmx_race'),
      'the BMX floor is a guardrail the lightest rider still clears',
    )
  })

  test('13. Heavy touring on 45 mm: load split, casing capacity & the clamp digest', () => {
    const buildTouring = (
      luggageDistribution: LuggageDistribution,
      tireWidthMm = 45,
      extra: Partial<SetupOptions> = {},
    ): SetupOptions => ({
      bikeType: 'touring',
      riderWeightKg: 110,
      bikeWeightKg: 15,
      gearWeightKg: 30,
      surface: 'dry_asphalt',
      luggageDistribution,
      frontWheel: { tireWidthMm, tubeType: 'tubes' },
      ...extra,
    })

    const widthCeiling = maximumPressureBar(45)
    const rearRack = calculate(buildTouring('rear_rack'))
    const bikepacking = calculate(buildTouring('bikepacking'))

    expectBetween(widthCeiling, 5, 5.5, 'capacity of a 45 mm casing')

    // v2.0 Step 15: with no discipline pressure factor left, a 155 kg system on a
    // 45 mm casing closes on the casing rating itself — the rear-rack setup is the
    // one that actually reaches it, the bikepacking split stays below.
    assert.equal(rearRack.rearMaxWidthCeilingApplied, true)
    assert.equal(bikepacking.rearMaxWidthCeilingApplied, false)
    assert.ok(
      rearRack.rear.bar <= widthCeiling,
      `the rear stays inside the ${widthCeiling.toFixed(1)} bar capacity`,
    )
    expectBetween(rearRack.rear.bar, 4, 5.2, 'loaded rear-rack rear')

    // The load split is the point: the rack raises the rear and unloads the front
    // compared with the bikepacking distribution of the same mass.
    assert.ok(rearRack.rear.bar > rearRack.front.bar, 'the loaded rear stays above the front')
    assert.ok(rearRack.front.bar < bikepacking.front.bar, 'a rear rack unloads the front wheel')
    assert.ok(rearRack.rear.bar > bikepacking.rear.bar, 'and loads the rear wheel')

    // The maximum load the form allows does reach the casing capacity on a narrow
    // touring tire, and the shared text warns about it.
    const clamped = buildTouring('rear_rack', 28, {
      riderWeightKg: 200,
      bikeWeightKg: 45,
      gearWeightKg: 150,
    })
    const clampedResult = calculate(clamped)
    assert.equal(clampedResult.maxWidthCeilingApplied, true, 'the maximum load is clamped')
    assert.ok(clampedResult.rear.bar <= maximumPressureBar(28) + 0.05)

    const summary = formatCalculationSummary(buildInput(clamped), clampedResult)
    assert.ok(summary.includes('Предел для ширины покрышки'), 'the digest explains the clamp')
    assert.ok(summary.endsWith(CALCULATION_SIGNATURE))
  })

  test('14. Cargo bike (90 + 35 + 50 kg, 20"): 4.5 bar window & 2.0 bar floor', () => {
    const result = calculate({
      bikeType: 'cargo',
      riderWeightKg: 90,
      bikeWeightKg: 35,
      gearWeightKg: 50,
      surface: 'dry_asphalt',
      luggageDistribution: 'front_cargo',
      frontWheel: { tireWidthMm: 55, diameter: '20' },
    })

    assert.ok(result.front.bar > result.rear.bar, 'the front platform carries the cargo')
    // Step 7.3: heavy-duty 20" cargo casings are rated ~4.5 bar, so the loaded
    // wheels stay inside that window instead of the 3.8 bar width capacity.
    assert.equal(effectiveMaximumPressureBar('cargo', buildWheelSpec('cargo')), 4.5)
    expectBetween(result.front.bar, 2, 4.5, 'front')
    expectBetween(result.rear.bar, 2, 4.5, 'rear')

    // An unloaded cargo bike keeps a firm 2.5-3 bar under its heavy frame; the
    // 2.0 bar floor is a guardrail, not the everyday target of a loaded bike.
    assert.equal(minimumPressureBar(55, 'cargo'), 2)
    const light = calculate({
      bikeType: 'cargo',
      riderWeightKg: 60,
      bikeWeightKg: 25,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 55, diameter: '20' },
    })
    expectBetween(light.front.bar, 2, 3, 'unladen front')
    expectBetween(light.rear.bar, 2, 3.2, 'unladen rear')

    // The lightest rider the form allows lands on the 2.0 bar cargo floor.
    const lightest = calculate({
      bikeType: 'cargo',
      riderWeightKg: 30,
      bikeWeightKg: 25,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 55, diameter: '20' },
    })
    assert.equal(lightest.front.bar, 2, 'the cargo floor holds the lightest setup')
    assert.equal(lightest.rear.bar, 2)

    // Fully loaded (200 kg rider + 45 kg bike + 150 kg cargo) the ceiling binds.
    const loaded = calculate({
      bikeType: 'cargo',
      riderWeightKg: 200,
      bikeWeightKg: 45,
      gearWeightKg: 150,
      surface: 'dry_asphalt',
      luggageDistribution: 'front_cargo',
      frontWheel: { tireWidthMm: 55, diameter: '20' },
    })
    assert.equal(loaded.front.bar, 4.5, 'the front stays on the cargo ceiling')
    assert.equal(loaded.frontMaxWidthCeilingApplied, true)
    assert.ok(
      loaded.front.bar > maximumPressureBar(55),
      'the cargo window is wider than the ordinary 3.8 bar width cap',
    )
    assert.ok((loaded.frontInflationBar ?? 0) <= 4.5, 'the inflation advice respects it too')
  })

  test('15. ETRTO hookless safety limit clamps at 5.0 bar', () => {
    const result = calculate({
      bikeType: 'road',
      riderWeightKg: 110,
      bikeWeightKg: 9,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes', rimType: 'hookless' },
    })

    assert.equal(result.front.bar, 5)
    assert.equal(result.rear.bar, 5)
    assert.equal(result.frontHooklessLimited, true)
    assert.equal(result.rearHooklessLimited, true)
    assert.ok(result.front.psi <= 73, `5.0 bar is at most 73 psi, received ${result.front.psi}`)
    assert.ok((result.frontInflationBar ?? 0) <= 5, 'the inflation advice is capped as well')
  })


  test('16. Cold weather, physics monotonicity & tire width bounds', () => {
    // Charles's Law: +20 °C indoors → −15 °C outside.
    const cold = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'dry_asphalt',
      inflationTempC: 20,
      ridingTempC: -15,
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
    })
    assert.equal(cold.hasSignificantTempDiff, true)
    assert.equal(cold.front.bar, 5.2)
    assert.ok((cold.frontInflationBar ?? 0) > cold.front.bar, 'pump harder than the target when cold')
    assert.ok((cold.rearInflationBar ?? 0) > cold.rear.bar)
    assert.ok((cold.frontInflationPsi ?? 0) > cold.front.psi)
    expectBetween(cold.frontInflationBar ?? 0, 6, 6.2, 'inflation advice')

    const neutral = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
    })
    assert.equal(neutral.hasSignificantTempDiff, false)
    assert.equal(neutral.frontInflationBar, neutral.front.bar)

    // Weight monotonicity on the same 28 mm road tire.
    const road = (riderWeightKg: number): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg,
        surface: 'dry_asphalt',
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
      })
    assert.equal(road(85).front.bar, 5.2)
    assert.ok(road(100).front.bar > road(85).front.bar, 'more rider weight → more front pressure')
    assert.ok(road(100).rear.bar > road(85).rear.bar, 'more rider weight → more rear pressure')

    // Tube type monotonicity on the same 40 mm gravel tire.
    const gravel = (tubeType: TubeType): PressureResult =>
      calculate({
        bikeType: 'gravel',
        riderWeightKg: 85,
        surface: 'gravel_light',
        frontWheel: { tireWidthMm: 40, tubeType },
      })
    const tubes = gravel('tubes')
    const tubeless = gravel('tubeless')
    const insert = gravel('tubeless_insert')
    assert.ok(tubes.front.bar > tubeless.front.bar, 'tubeless runs softer than tubes')
    assert.ok(tubeless.front.bar > insert.front.bar, 'an insert runs softer than plain tubeless')
    assert.ok(tubes.rear.bar > tubeless.rear.bar)
    assert.ok(tubeless.rear.bar > insert.rear.bar)

    // Rim material monotonicity: carbon rims run slightly softer.
    const rim = (rimMaterial: RimMaterial): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', rimMaterial },
      })
    assert.ok(rim('carbon').front.bar < rim('alloy').front.bar, 'carbon rims run softer')

    // Tire width bounds: 18–135 mm, no clamping inside the adventure-gravel range.
    assert.equal(TIRE_WIDTH_MIN_MM, 18)
    assert.equal(TIRE_WIDTH_MAX_MM, 135)
    for (const widthMm of [47, 50, 55, 57, 61, 65, 70, 89]) {
      assert.equal(clampTireWidthMm(widthMm), widthMm, `${widthMm} mm must not be clamped`)
      assert.equal(parseTireWidthInput(String(widthMm), 'mm', 0), widthMm)
    }
    for (const inches of ['2.0', '2.25', '2.5', '3.5']) {
      const widthMm = parseTireWidthInput(inches, 'in', 0)
      assert.ok(widthMm >= 50 && widthMm <= 89, `${inches} in became ${widthMm} mm`)
    }
    assert.equal(clampTireWidthMm(TIRE_WIDTH_MAX_MM + 5), TIRE_WIDTH_MAX_MM)
    assert.equal(clampTireWidthMm(TIRE_WIDTH_MIN_MM - 1), TIRE_WIDTH_MIN_MM)
    assert.ok(inchesToTireWidthMm(TIRE_WIDTH_MAX_INCHES) <= TIRE_WIDTH_MAX_MM)
    assert.ok(parseTireWidthInput('4.8', 'in', 0) >= 120, 'fat-bike widths still fit')

    // A 65 mm tire starts the plus tier but still calculates far above its floor.
    const wideGravel = calculate({
      bikeType: 'gravel',
      riderWeightKg: 85,
      surface: 'gravel_light',
      frontWheel: { tireWidthMm: 65, tubeType: 'tubeless' },
    })
    assert.ok(wideGravel.front.bar >= MIN_PLUS_PRESSURE_BAR)
    assert.ok(wideGravel.front.bar > MIN_STANDARD_PRESSURE_BAR)
  })

  test('17. Per-width maximum pressure ceiling (8.5 bar on 25 mm → 2.0 bar on 85 mm+)', () => {
    // Anchors of the capacity curve.
    expectBetween(maximumPressureBar(18), 8.4, 8.6, '18 mm')
    expectBetween(maximumPressureBar(25), 8.4, 8.6, '25 mm')
    expectBetween(maximumPressureBar(30), 7, 7.5, '30 mm')
    expectBetween(maximumPressureBar(45), 5, 5.5, '45 mm')
    expectBetween(maximumPressureBar(55), 3.7, 3.9, '55 mm')
    expectBetween(maximumPressureBar(61), 3.7, 3.9, '61 mm')
    expectBetween(maximumPressureBar(85), 1.9, 2.1, '85 mm fat tire')
    expectBetween(maximumPressureBar(135), 1.9, 2.1, '135 mm fat tire')

    // Flat ends and a monotone body: a wider casing never allows more pressure.
    assert.equal(maximumPressureBar(18), maximumPressureBar(25), 'narrow tires share 8.5 bar')
    assert.equal(maximumPressureBar(85), maximumPressureBar(135), 'fat tires share 2.0 bar')
    let previousBar = maximumPressureBar(TIRE_WIDTH_MIN_MM)
    for (let widthMm = TIRE_WIDTH_MIN_MM; widthMm <= TIRE_WIDTH_MAX_MM; widthMm += 1) {
      const ceiling = maximumPressureBar(widthMm)
      assert.ok(
        ceiling <= previousBar + 1e-9,
        `${widthMm} mm ceiling must not rise: ${ceiling} > ${previousBar}`,
      )
      previousBar = ceiling
    }
    assert.ok(maximumPressureBar(45) > maximumPressureBar(55), '45 mm holds more than 55 mm')

    // No setup can exceed its ceiling — not even the heaviest load the form allows.
    for (const tireWidthMm of [28, 32, 40, 45, 50, 55, 61]) {
      const result = calculate({
        bikeType: 'touring',
        riderWeightKg: 200,
        bikeWeightKg: 45,
        gearWeightKg: 150,
        surface: 'dry_asphalt',
        luggageDistribution: 'rear_rack',
        frontWheel: { tireWidthMm, tubeType: 'tubes' },
      })
      const ceiling = maximumPressureBar(tireWidthMm)
      assert.ok(
        result.front.bar <= ceiling + 0.05,
        `${tireWidthMm} mm front ${result.front.bar} bar must stay at ${ceiling} bar`,
      )
      assert.ok(
        result.rear.bar <= ceiling + 0.05,
        `${tireWidthMm} mm rear ${result.rear.bar} bar must stay at ${ceiling} bar`,
      )
      assert.equal(result.maxWidthCeilingApplied, true, `${tireWidthMm} mm must flag the clamp`)
      assert.ok(
        (result.frontInflationBar ?? 0) <= ceiling + 0.05,
        'the inflation advice is capped too',
      )
    }

    // A normal road setup never touches the ceiling.
    const road = calculate({
      bikeType: 'road',
      riderWeightKg: 85,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes' },
    })
    assert.equal(road.maxWidthCeilingApplied, false)
  })

  test('18. Shareable summary ends with the "Посчитано в @BikeTPCbot" signature', () => {
    const input = buildInput({
      bikeType: 'mtb_xc',
      riderWeightKg: 78,
      bikeWeightKg: 12,
      surface: 'gravel_light',
      frontWheel: { tireWidthMm: 61, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
    })
    const summary = formatCalculationSummary(input, calculateTirePressure(input))
    const lines = summary.split('\n')

    assert.equal(CALCULATION_SIGNATURE, 'Посчитано в @BikeTPCbot')
    assert.equal(lines[lines.length - 1], 'Посчитано в @BikeTPCbot', 'the signature closes the block')
    assert.ok(summary.includes('@BikeTPCbot'))
    assert.ok(!summary.includes('http'), 'no URL prefix, so Telegram shows no link preview')
    assert.ok(summary.endsWith(CALCULATION_SIGNATURE))
    assert.ok(lines.every((line) => line.length > 0), 'the shared text has no blank lines')
  })

  test('19. Folding defaults, 16" vs 20" air volume & the bonus 32" wheel', () => {
    // --- Automatic default wheel diameter per discipline ---
    const expectedDiameters: readonly (readonly [BikeType, WheelDiameter])[] = [
      ['road', '700c'],
      ['tt', '700c'],
      ['track', '700c'],
      ['gravel', '700c'],
      ['cyclocross', '700c'],
      ['city', '700c'],
      ['touring', '700c'],
      ['mtb_xc', '29'],
      ['mtb_trail', '29'],
      ['mtb_enduro', '29'],
      ['mtb_dh', '29'],
      ['fat', '26'],
      ['folding', '20'],
      ['bmx_race', '20'],
      ['bmx_park', '20'],
      ['cargo', '20'],
      ['dirt', '26'],
    ]
    for (const [bikeType, diameter] of expectedDiameters) {
      assert.equal(getDefaultWheelSpec(bikeType).diameter, diameter, `${bikeType} rides ${diameter}`)
    }

    // A discipline switch in the form applies that wheel, not just the label.
    const roadSetup = buildInput({ bikeType: 'road', riderWeightKg: 75 })
    const asFolding = applyBikeType(roadSetup, 'folding')
    assert.equal(asFolding.bike.bikeType, 'folding')
    assert.equal(asFolding.bike.frontWheel.diameter, '20')
    assert.equal(asFolding.bike.frontWheel.tireWidthMm, 45)
    assert.equal(asFolding.bike.rearWheel.diameter, '20')
    assert.equal(applyBikeType(roadSetup, 'mtb_xc').bike.frontWheel.diameter, '29')
    assert.equal(applyBikeType(roadSetup, 'fat').bike.frontWheel.diameter, '26')
    assert.equal(applyBikeType(roadSetup, 'cargo').bike.frontWheel.diameter, '20')
    assert.equal(applyBikeType(roadSetup, 'gravel').bike.frontWheel.diameter, '700c')

    // Every diameter of the Pro wheel selector is still selectable.
    const diameterValues = WHEEL_DIAMETER_OPTIONS.map((option) => option.value)
    for (const diameter of [
      '700c',
      '650b',
      '32',
      '29',
      '27.5',
      '26',
      '24',
      '20',
      '16',
    ] as WheelDiameter[]) {
      assert.ok(diameterValues.includes(diameter), `${diameter} must stay selectable`)
    }

    // --- Folding bike: 20" / 45 mm by default, 16" / 35 mm on demand ---
    const folding = getDefaultWheelSpec('folding')
    assert.equal(folding.diameter, '20')
    assert.equal(folding.tireWidthMm, 45)
    assert.equal(getTireWidthForWheelDiameter('folding', '16'), 35)
    assert.equal(getTireWidthForWheelDiameter('folding', '20'), 45)
    assert.equal(getTireWidthForWheelDiameter('road', '16'), null, 'only folding resizes its tire')

    const foldingInput = buildInput({ bikeType: 'folding', riderWeightKg: 75 })
    const folding16Input = applyWheelDiameter(foldingInput, '16')
    assert.equal(folding16Input.bike.frontWheel.diameter, '16')
    assert.equal(folding16Input.bike.frontWheel.tireWidthMm, 35)
    assert.equal(folding16Input.bike.rearWheel.tireWidthMm, 35)
    const foldingBackTo20 = applyWheelDiameter(folding16Input, '20')
    assert.equal(foldingBackTo20.bike.frontWheel.diameter, '20')
    assert.equal(foldingBackTo20.bike.frontWheel.tireWidthMm, 45)

    // Any other discipline keeps the width the rider entered.
    const road650b = applyWheelDiameter(buildInput({ bikeType: 'road', riderWeightKg: 75 }), '650b')
    assert.equal(road650b.bike.frontWheel.diameter, '650b')
    assert.equal(road650b.bike.frontWheel.tireWidthMm, 28)

    // --- Folding pressures: 20" balloon vs 16" Brompton wheel ---
    const folding20 = calculate({ bikeType: 'folding', riderWeightKg: 75 })
    expectBetween(folding20.front.bar, 2.7, 3.1, 'folding 20" front')
    expectBetween(folding20.rear.bar, 3.4, 3.8, 'folding 20" rear')

    const folding16 = calculate({
      bikeType: 'folding',
      riderWeightKg: 75,
      frontWheel: { diameter: '16', tireWidthMm: 35 },
    })
    expectBetween(folding16.front.bar, 4.0, 4.4, 'folding 16" front')
    expectBetween(folding16.rear.bar, 5.0, 5.4, 'folding 16" rear')
    assert.ok(folding16.front.bar > folding20.front.bar, 'the 16" wheel needs more pressure')
    assert.ok(folding16.rear.bar > folding20.rear.bar)

    // The folding window: 7.5 bar on the 16" tire, 5.5 bar on the 20" balloon.
    assert.equal(effectiveMaximumPressureBar('folding', folding), 5.5)
    assert.equal(effectiveMaximumPressureBar('folding', { ...folding, diameter: '16' }), 7.5)
    assert.equal(minimumPressureBar(45, 'folding'), 2.5)
    assert.equal(minimumPressureBar(35, 'folding'), 2.5)
    const lightFolding = calculate({ bikeType: 'folding', riderWeightKg: 40 })
    assert.equal(lightFolding.front.bar, 2.5, 'a light folding rider stays on the 2.5 bar floor')
    assert.equal(lightFolding.rear.bar, 2.5)
    const heavyFolding16 = calculate({
      bikeType: 'folding',
      riderWeightKg: 200,
      frontWheel: { diameter: '16', tireWidthMm: 35 },
    })
    const heavyFolding20 = calculate({ bikeType: 'folding', riderWeightKg: 200 })
    // v2.0: the 200 kg setup sits just below both windows (7.0 / 5.3 bar) instead
    // of pinning them, so the assertion checks the ceilings rather than equality.
    expectBetween(heavyFolding16.front.bar, 6.5, 7.5, 'heavy 16" folding front')
    expectBetween(heavyFolding20.front.bar, 5.0, 5.5, 'heavy 20" folding front')
    assert.ok(heavyFolding16.front.bar > heavyFolding20.front.bar, 'the 16" window is wider')

    // --- Air-volume scaling of the wheel factor ---
    const ratio16Over20 = wheelDiameterFactor('16') / wheelDiameterFactor('20')
    assert.ok(
      ratio16Over20 >= 1.04 && ratio16Over20 <= 1.08,
      `16" must run 4–8 % above 20", got ${ratio16Over20}`,
    )
    const ratio32Over29 = wheelDiameterFactor('32') / wheelDiameterFactor('29')
    assert.ok(
      ratio32Over29 >= 0.95 && ratio32Over29 <= 0.98,
      `32" must run 2–5 % below 29", got ${ratio32Over29}`,
    )
    assert.equal(wheelDiameterFactor('700c'), wheelDiameterFactor('29'), '700c and 29" share air volume')
    assert.equal(wheelDiameterFactor('650b'), wheelDiameterFactor('27.5'))
    assert.ok(wheelDiameterFactor('20') > 1.1, 'the 20" wheel holds far less air than 29"')
    assert.ok(wheelDiameterFactor('32') < 1, 'the 32" wheel holds more air than 29"')

    // The same jump shows up in the calculated pressure of a 50 mm casing, where
    // one 0.1 bar rounding step is well below the measured difference (a 60 mm
    // casing would sit on the 2.4 bar BMX floor on both wheels and hide it).
    const parkWheel = (diameter: WheelDiameter): PressureResult =>
      calculate({
        bikeType: 'bmx_park',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        frontWheel: { diameter, tireWidthMm: 50, tubeType: 'tubes' },
      })
    const park20 = parkWheel('20')
    const park16 = parkWheel('16')
    assert.ok(park16.front.bar > park20.front.bar, '16" > 20" on the same width and load')
    assert.ok(park16.rear.bar > park20.rear.bar)
    const measured16Over20 = park16.rear.bar / park20.rear.bar
    // The wheel-size term is ~2.5–3 % on a 50 mm casing, and one 0.1 bar rounding
    // step of these pressures is of the same order, so the band starts at 2 %.
    assert.ok(
      measured16Over20 >= 1.02 && measured16Over20 <= 1.1,
      `the engine must move 16" above 20", got ${measured16Over20}`,
    )

    // --- Bonus 32" wheel: a slightly larger air chamber runs softer ---
    const roadWheel = (diameter: WheelDiameter): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg: 105,
        bikeWeightKg: 9,
        surface: 'dry_asphalt',
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter },
      })
    const road29 = roadWheel('29')
    const road700c = roadWheel('700c')
    const road32 = roadWheel('32')
    assert.equal(road700c.front.bar, road29.front.bar, '700c and 29" calculate the same pressure')
    assert.ok(road32.front.bar < road29.front.bar, '32" runs softer than 29"/700c')
    const measured32Over29 = road32.front.bar / road29.front.bar
    assert.ok(
      measured32Over29 >= 0.95 && measured32Over29 <= 0.98,
      `32" must land ~2–5 % below 29", got ${measured32Over29}`,
    )

    // Every size step down needs more pressure at an equal width and load.
    const wheelLadder = (
      ['16', '20', '24', '26', '650b', '700c', '29', '32'] as WheelDiameter[]
    ).map((diameter) =>
      calculate({
        bikeType: 'gravel',
        riderWeightKg: 95,
        bikeWeightKg: 9,
        surface: 'dry_asphalt',
        frontWheel: { diameter, tireWidthMm: 40, tubeType: 'tubeless', rimInnerWidthMm: 24 },
      }),
    )
    for (let index = 1; index < wheelLadder.length; index += 1) {
      assert.ok(
        wheelLadder[index - 1].front.bar >= wheelLadder[index].front.bar,
        `the wheel ladder must not rise: ${wheelLadder[index - 1].front.bar} → ${wheelLadder[index].front.bar}`,
      )
    }
    assert.ok(
      wheelLadder[0].front.bar > wheelLadder[wheelLadder.length - 1].front.bar,
      '16" is the firmest and 32" the softest wheel of the ladder',
    )
  })

  test('20. Ride priority toggle: comfort / balance / speed inside every guardrail', () => {
    const roadSetup = (ridePriority: RidePriority): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        isProMode: true,
        ridePriority,
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter: '700c' },
      })

    // --- balance is the untouched 1.00× baseline of scenario 2 ---
    const balance = roadSetup('balance')
    expectBetween(balance.front.bar, 5.1, 5.5, 'balance front')
    expectBetween(balance.rear.bar, 5.5, 5.9, 'balance rear')
    assert.equal(balance.comfortWattDelta, 0, 'the baseline costs no comfort watts')
    // An explicit 'balance' calculates exactly like a missing priority.
    const unspecified = calculateTirePressure({
      ...buildInput({
        bikeType: 'road',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        isProMode: true,
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter: '700c' },
      }),
      ridePriority: undefined,
    })
    assert.deepEqual(unspecified.front, balance.front)
    assert.deepEqual(unspecified.rear, balance.rear)

    // --- comfort: −7 % ---
    const comfort = roadSetup('comfort')
    assert.ok(comfort.front.bar < balance.front.bar, 'comfort runs softer')
    assert.ok(comfort.rear.bar < balance.rear.bar, 'comfort runs softer on the rear too')
    const comfortRatio = comfort.front.bar / balance.front.bar
    assert.ok(
      comfortRatio >= 0.9 && comfortRatio <= 0.96,
      `comfort must land ~7 % below the baseline, got ${comfortRatio}`,
    )
    assert.ok((comfort.comfortWattDelta ?? 0) > 0, 'a comfort setup loses rolling watts')

    // --- speed: +7 % ---
    const speed = roadSetup('speed')
    assert.ok(speed.front.bar > balance.front.bar, 'speed runs firmer')
    assert.ok(speed.rear.bar > balance.rear.bar, 'speed runs firmer on the rear too')
    const speedRatio = speed.front.bar / balance.front.bar
    assert.ok(
      speedRatio >= 1.04 && speedRatio <= 1.1,
      `speed must land ~7 % above the baseline, got ${speedRatio}`,
    )
    assert.equal(speed.comfortWattDelta, 0, 'speed does not pay comfort watts')

    // --- Basic mode always calculates the neutral baseline ---
    const hiddenSpeed = calculateTirePressure({
      ...buildInput({
        bikeType: 'road',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter: '700c' },
      }),
      ridePriority: 'speed',
    })
    assert.deepEqual(
      hiddenSpeed.front,
      balance.front,
      'a hidden speed priority cannot leak into Basic mode',
    )
    const basicInput = applyModeSwitch(
      { ...buildInput({ bikeType: 'road', riderWeightKg: 85 }), isProMode: true, ridePriority: 'speed' },
      false,
    )
    assert.equal(basicInput.isProMode, false)
    assert.equal(basicInput.ridePriority, 'balance', 'leaving Pro resets the priority to balance')

    // --- lower guardrails hold in comfort mode as well ---
    const lightXc = (ridePriority: RidePriority): PressureResult =>
      calculate({
        bikeType: 'mtb_xc',
        riderWeightKg: 30,
        bikeWeightKg: 9,
        surface: 'gravel_light',
        isProMode: true,
        ridePriority,
        frontWheel: { tireWidthMm: 61, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
      })
    assert.equal(lightXc('balance').front.bar, MIN_STANDARD_PRESSURE_BAR)
    assert.equal(lightXc('comfort').front.bar, MIN_STANDARD_PRESSURE_BAR)
    assert.equal(lightXc('comfort').rear.bar, MIN_STANDARD_PRESSURE_BAR)
    assert.deepEqual(
      lightXc('comfort').front,
      lightXc('balance').front,
      'a 30 kg rider stays on the 1.1 bar floor instead of dropping 7 % below it',
    )

    const lightBmx = calculate({
      bikeType: 'bmx_race',
      riderWeightKg: 30,
      surface: 'dry_asphalt',
      isProMode: true,
      ridePriority: 'comfort',
      frontWheel: { tireWidthMm: 44, diameter: '20', tubeType: 'tubes' },
    })
    assert.equal(lightBmx.front.bar, 2.4, 'the BMX discipline floor survives comfort')

    // --- upper ceilings hold in speed mode as well ---
    const hooklessSpeed = calculate({
      bikeType: 'road',
      riderWeightKg: 110,
      bikeWeightKg: 9,
      surface: 'dry_asphalt',
      isProMode: true,
      ridePriority: 'speed',
      frontWheel: { tireWidthMm: 28, tubeType: 'tubes', rimType: 'hookless' },
    })
    assert.equal(hooklessSpeed.front.bar, 5, 'the ETRTO hookless cap still wins at +7 %')
    assert.equal(hooklessSpeed.rear.bar, 5)
    assert.equal(hooklessSpeed.frontHooklessLimited, true)
    assert.equal(hooklessSpeed.rearHooklessLimited, true)
    assert.ok((hooklessSpeed.frontInflationBar ?? 0) <= 5, 'the inflation advice is capped too')

    // A loaded touring casing stops at its per-width capacity, not at +7 %.
    const ceiling45 = maximumPressureBar(45)
    for (const ridePriority of ['comfort', 'balance', 'speed'] as RidePriority[]) {
      const loaded = calculate({
        bikeType: 'touring',
        riderWeightKg: 200,
        bikeWeightKg: 45,
        gearWeightKg: 150,
        surface: 'dry_asphalt',
        luggageDistribution: 'rear_rack',
        isProMode: true,
        ridePriority,
        frontWheel: { tireWidthMm: 45, tubeType: 'tubes' },
      })
      assert.equal(loaded.rearMaxWidthCeilingApplied, true, `${ridePriority} rear is clamped`)
      assert.ok(
        loaded.rear.bar <= ceiling45 + 0.05,
        `${ridePriority} rear must stop at ${ceiling45} bar, got ${loaded.rear.bar}`,
      )
      assert.ok(
        loaded.front.bar <= Math.min(9, ceiling45) + 0.05,
        `${ridePriority} front must stay inside the engine ceiling`,
      )
    }

    // No priority can escape the 9 bar engine / per-width capacity envelope.
    for (const tireWidthMm of [25, 32, 40, 55, 61]) {
      const ceiling = Math.min(9, maximumPressureBar(tireWidthMm))
      for (const ridePriority of ['comfort', 'balance', 'speed'] as RidePriority[]) {
        const extreme = calculate({
          bikeType: 'touring',
          riderWeightKg: 200,
          bikeWeightKg: 45,
          gearWeightKg: 150,
          surface: 'dry_asphalt',
          luggageDistribution: 'rear_rack',
          isProMode: true,
          ridePriority,
          frontWheel: { tireWidthMm, tubeType: 'tubes' },
        })
        assert.ok(
          extreme.front.bar <= ceiling + 0.05 && extreme.rear.bar <= ceiling + 0.05,
          `${tireWidthMm} mm in ${ridePriority}: expected at most ${ceiling} bar, got ${extreme.front.bar} / ${extreme.rear.bar}`,
        )
      }
    }

    // --- carbon rim: speed keeps its full dry-tarmac stiffness ---
    const carbon = (
      ridePriority: RidePriority,
      rimMaterial: RimMaterial,
      surface: SurfaceType = 'dry_asphalt',
    ): PressureResult =>
      calculate({
        bikeType: 'road',
        riderWeightKg: 85,
        surface,
        isProMode: true,
        ridePriority,
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', rimMaterial },
      })

    assert.ok(
      carbon('balance', 'carbon').front.bar < carbon('balance', 'alloy').front.bar,
      'carbon rims run softer in the neutral baseline',
    )
    assert.ok(
      carbon('comfort', 'carbon').front.bar < carbon('comfort', 'alloy').front.bar,
      'comfort keeps the carbon discount',
    )
    assert.equal(
      carbon('speed', 'carbon').front.bar,
      carbon('speed', 'alloy').front.bar,
      'speed bypasses the −3.5 % carbon discount on tarmac',
    )
    assert.equal(carbon('speed', 'carbon').rear.bar, carbon('speed', 'alloy').rear.bar)
    assert.equal(
      carbon('speed', 'carbon', 'dry_asphalt').front.bar,
      carbon('speed', 'alloy', 'dry_asphalt').front.bar,
      'dry asphalt counts as dry tarmac',
    )
    assert.ok(
      carbon('speed', 'carbon', 'gravel_light').front.bar <
        carbon('speed', 'alloy', 'gravel_light').front.bar,
      'a loose surface keeps the comfort discount even in speed mode',
    )

    // --- share text names the priority only when it is not the baseline ---
    const summaryFor = (ridePriority: RidePriority, isProMode = true): string => {
      const input = buildInput({
        bikeType: 'road',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        isProMode,
        ridePriority,
        frontWheel: { tireWidthMm: 28, tubeType: 'tubes', diameter: '700c' },
      })
      return formatCalculationSummary(input, calculateTirePressure(input))
    }

    const balanceDigest = summaryFor('balance')
    const comfortDigest = summaryFor('comfort')
    const speedDigest = summaryFor('speed')
    const basicDigest = summaryFor('speed', false)

    assert.ok(!balanceDigest.includes('Приоритет'), 'balance needs no priority note')
    assert.ok(!basicDigest.includes('Приоритет'), 'Basic mode never reports a priority')
    assert.ok(comfortDigest.includes('🛋️ Приоритет: Комфорт'), 'comfort is named in the digest')
    assert.ok(comfortDigest.includes('−7% давления'), 'comfort explains the discount')
    assert.ok(speedDigest.includes('⚡ Приоритет: Скорость'), 'speed is named in the digest')
    assert.ok(speedDigest.includes('+7% давления'), 'speed explains the surcharge')

    for (const digest of [balanceDigest, comfortDigest, speedDigest]) {
      const lines = digest.split('\n')
      assert.equal(CALCULATION_SIGNATURE, 'Посчитано в @BikeTPCbot')
      assert.equal(
        lines[lines.length - 1],
        CALCULATION_SIGNATURE,
        'the signature stays the exact final line',
      )
    }
  })

  test('21. MTB XC 55 mm on wet vs dry tarmac (85 + 10 kg, tubeless, 29")', () => {
    const buildSetup = (surface: SurfaceType, bikeType: BikeType = 'mtb_xc'): SetupOptions => ({
      bikeType,
      riderWeightKg: 85,
      bikeWeightKg: 10,
      surface,
      frontWheel: { tireWidthMm: 55, tubeType: 'tubeless', diameter: '29' },
    })

    const wet = calculate(buildSetup('wet_asphalt'))
    expectBetween(wet.front.bar, 1.9, 2.1, 'wet front')
    expectBetween(wet.rear.bar, 2.2, 2.4, 'wet rear')

    const dry = calculate(buildSetup('dry_asphalt'))
    expectBetween(dry.front.bar, 2.0, 2.2, 'dry front')
    expectBetween(dry.rear.bar, 2.3, 2.5, 'dry rear')

    // Step 12: wet tarmac is a realistic −3 % adjustment, not the old −5 %.
    // At ~2 bar that is below the 0.1 bar output step, so the finer psi
    // resolution of the very same targets carries the comparison.
    assert.ok(dry.front.psi > wet.front.psi, 'wet tarmac runs softer than dry tarmac')
    assert.ok(dry.rear.psi > wet.rear.psi, 'and the rear separates the two surfaces')
    const wetRatio = wet.front.bar / dry.front.bar
    assert.ok(
      wetRatio >= 0.9 && wetRatio <= 1,
      `wet asphalt must stay within a few percent of dry, got ${wetRatio}`,
    )

    // Parity: on the very same 55 mm casing the frame label (gravel vs XC) may
    // only move the axle split, not the pressure class.
    const gravel = calculate(buildSetup('dry_asphalt', 'gravel'))
    expectBetween(gravel.front.bar, 2.0, 2.2, 'gravel dry front')
    expectBetween(gravel.rear.bar, 2.2, 2.4, 'gravel dry rear')
    const frontParity = dry.front.bar / gravel.front.bar
    const rearParity = dry.rear.bar / gravel.rear.bar
    assert.ok(
      frontParity >= 0.9 && frontParity <= 1.1,
      `gravel vs XC front must diverge by <= 10 %, got ${frontParity}`,
    )
    assert.ok(
      rearParity >= 0.9 && rearParity <= 1.1,
      `gravel vs XC rear must diverge by <= 10 %, got ${rearParity}`,
    )
  })

  test('22. MTB Trail 61 mm on dry tarmac (71.5 + 9.5 + 2 kg, tubeless, 29")', () => {
    const result = calculate({
      bikeType: 'mtb_trail',
      riderWeightKg: 71.5,
      bikeWeightKg: 9.5,
      gearWeightKg: 2,
      surface: 'dry_asphalt',
      frontWheel: { tireWidthMm: 61, tubeType: 'tubeless', diameter: '29', rimInnerWidthMm: 30 },
    })

    expectBetween(result.front.bar, 1.5, 1.8, 'front')
    expectBetween(result.rear.bar, 1.7, 1.95, 'rear')
    assert.ok(result.rear.bar > result.front.bar, 'the rear wheel carries more load')
    assert.ok(
      result.front.bar > MIN_STANDARD_PRESSURE_BAR,
      'a 61 mm casing stays off the 1.1 bar floor',
    )
    // 1.8 / 2.1 bar is well inside the 3.8 bar capacity of a 61 mm casing.
    assert.equal(result.maxWidthCeilingApplied, false, 'no width clamp on a supported pressure')
  })

  test('23. Width curve 47 → 53 → 62 → 76 mm: monotone, no cliff', () => {
    const atWidth = (tireWidthMm: number): PressureResult =>
      calculate({
        bikeType: 'mtb_xc',
        riderWeightKg: 85,
        surface: 'dry_asphalt',
        frontWheel: {
          tireWidthMm,
          tubeType: 'tubeless',
          diameter: '29',
          // Neutral rim for every width, so the air chamber equals the casing.
          rimInnerWidthMm: Math.round(tireWidthMm * 0.6 * 10) / 10,
        },
      })

    const widths = [47, 53, 62, 76] as const
    const pressures = widths.map((widthMm) => atWidth(widthMm).front.bar)

    for (let index = 1; index < pressures.length; index += 1) {
      assert.ok(
        pressures[index - 1] > pressures[index],
        `${widths[index - 1]} mm (${pressures[index - 1]} bar) must be firmer than ${widths[index]} mm (${pressures[index]} bar)`,
      )
    }

    // The old anchors dropped 31 % in the first 6 mm; the smoothed curve must not.
    const drop47To53 = (pressures[0] - pressures[1]) / pressures[0]
    assert.ok(
      drop47To53 < 0.3,
      `the 47 → 53 mm step must stay under 30 %, got ${(drop47To53 * 100).toFixed(1)} %`,
    )
    assert.ok(
      pressures[pressures.length - 1] > MIN_STANDARD_PRESSURE_BAR,
      'even a 76 mm casing stays above the 1.1 bar floor at 85 kg',
    )
  })
})

