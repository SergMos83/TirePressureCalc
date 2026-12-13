import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  calculateTirePressure,
  effectiveMaximumPressureBar,
  maximumPressureBar,
  minimumPressureBar,
  wheelDiameterFactor,
} from '@/core/calculator'
import {
  MAX_RIDER_WEIGHT_KG,
  MIN_RIDER_WEIGHT_KG,
  TEMPERATURE_MAX_C,
  TEMPERATURE_MIN_C,
  getDefaultWheelSpec,
} from '@/core/defaults'
import type {
  BikeType,
  CasingType,
  CalculationInput,
  MtbSuspension,
  PressureResult,
  RimMaterial,
  RimType,
  SurfaceType,
  TubeType,
  WheelDiameter,
  WheelSpec,
} from '@/types/calculator'

/**
 * Stress matrix of the v2.0 torus-volume contact-patch engine.
 *
 * The suite walks the edges of the `CalculationInput` domain through the public
 * API (`calculateTirePressure`) instead of poking at internals: wheel sizes from
 * 20" to 700c, casing widths from the 18 mm floor to a 120 mm floatation tire,
 * riders from the 30 kg clamp to the 200 kg clamp, temperatures from −60 °C to
 * +100 °C, the 5.0 bar hookless cap and the monotonicity the physics must keep
 * (wider casing → softer, heavier rider → firmer).
 *
 * Every scenario is also checked against the safety envelope the UI promises —
 * `minimumPressureBar()` … `effectiveMaximumPressureBar()` — so a stress case can
 * never silently leave the window the result panel explains to the rider.
 */

/** A wheel of the matrix: the discipline preset with the tested fields overridden. */
interface WheelOverride {
  readonly diameter?: WheelDiameter
  readonly tireWidthMm?: number
  readonly rimInnerWidthMm?: number
  readonly tubeType?: TubeType
  readonly rimType?: RimType
  readonly rimMaterial?: RimMaterial
  readonly casingType?: CasingType
}

/** One point of the matrix; everything not listed keeps the discipline preset. */
interface StressSetup {
  readonly bikeType: BikeType
  readonly riderWeightKg: number
  /** Front wheel overrides — the rear wheel copies them unless `rearWheel` is set. */
  readonly wheel?: WheelOverride
  readonly rearWheel?: WheelOverride
  readonly surface?: SurfaceType
  /** MTB frame type; omitted = the calibrated full-suspension baseline. */
  readonly mtbSuspension?: MtbSuspension
  readonly inflationTempC?: number
  readonly ridingTempC?: number
}

/** Bike mass of every scenario, so only the rider mass varies between the cases. */
const REFERENCE_BIKE_WEIGHT_KG = 9

/** Complete wheel of the matrix: discipline preset plus the tested overrides. */
function buildWheel(bikeType: BikeType, override: WheelOverride | undefined): WheelSpec {
  const preset = getDefaultWheelSpec(bikeType)
  if (override === undefined) {
    return preset
  }
  return {
    diameter: override.diameter ?? preset.diameter,
    tireWidthMm: override.tireWidthMm ?? preset.tireWidthMm,
    tubeType: override.tubeType ?? preset.tubeType,
    rimInnerWidthMm: override.rimInnerWidthMm ?? preset.rimInnerWidthMm,
    rimType: override.rimType ?? preset.rimType,
    rimMaterial: override.rimMaterial ?? preset.rimMaterial,
    casingType: override.casingType ?? preset.casingType,
  }
}

/** Complete Pro-mode input of one matrix point (no luggage, neutral priority). */
function buildInput(setup: StressSetup): CalculationInput {
  return {
    riderWeightKg: setup.riderWeightKg,
    gearWeightKg: 0,
    surface: setup.surface ?? 'dry_asphalt',
    bike: {
      bikeType: setup.bikeType,
      bikeWeightKg: REFERENCE_BIKE_WEIGHT_KG,
      frontWheel: buildWheel(setup.bikeType, setup.wheel),
      rearWheel: buildWheel(setup.bikeType, setup.rearWheel ?? setup.wheel),
    },
    isProMode: true,
    inflationTempC: setup.inflationTempC,
    ridingTempC: setup.ridingTempC,
    mtbSuspension: setup.mtbSuspension,
  }
}

/** Runs the engine on one matrix point and validates its safety window. */
function runAndCheck(setup: StressSetup): PressureResult {
  const input = buildInput(setup)
  const result = calculateTirePressure(input)
  assertInsideSafetyWindow(result, input)
  return result
}

/** Both wheels stay inside the guardrail window their own casing defines. */
function assertInsideSafetyWindow(result: PressureResult, input: CalculationInput): void {
  const { bikeType } = input.bike
  const wheels: readonly (readonly [number, WheelSpec, string])[] = [
    [result.front.bar, input.bike.frontWheel, 'front'],
    [result.rear.bar, input.bike.rearWheel, 'rear'],
  ]

  for (const [bar, spec, label] of wheels) {
    const minBar = minimumPressureBar(spec.tireWidthMm, bikeType)
    const maxBar = effectiveMaximumPressureBar(bikeType, spec)
    assert.ok(Number.isFinite(bar), `${label}: pressure must stay finite`)
    assert.ok(
      bar >= minBar && bar <= maxBar,
      `${label}: ${bar} bar must stay inside [${minBar}, ${maxBar}] bar`,
    )
  }
}

describe('v2.0 physics engine stress matrix', () => {
  // 1. Wheel-size volumetric term: 650B (584 mm) vs 700c (622 mm) bead seat.
  test('1. 650B (584 mm) vs 700c (622 mm) keeps the smaller wheel firmer', () => {
    const smallerWheel: WheelOverride = { diameter: '650b', tireWidthMm: 32, tubeType: 'tubes' }
    const referenceWheel: WheelOverride = { diameter: '700c', tireWidthMm: 32, tubeType: 'tubes' }
    const setup = { bikeType: 'cyclocross', riderWeightKg: 100 } as const

    const pressure650b = runAndCheck({ ...setup, wheel: smallerWheel })
    const pressure700c = runAndCheck({ ...setup, wheel: referenceWheel })

    assert.ok(
      wheelDiameterFactor('650b') > wheelDiameterFactor('700c'),
      'the 584 mm bead seat must carry the bigger volumetric factor of the two',
    )
    assert.ok(
      pressure650b.front.bar > pressure700c.front.bar,
      `650B front ${pressure650b.front.bar} bar must be firmer than 700c ${pressure700c.front.bar} bar`,
    )
    assert.ok(
      pressure650b.rear.bar > pressure700c.rear.bar,
      `650B rear ${pressure650b.rear.bar} bar must be firmer than 700c ${pressure700c.rear.bar} bar`,
    )
  })

  // 2. Small-wheel sanity bounds: 20" BMX/city wheel vs a 26" MTB wheel.
  test('2. 20-inch (406 mm) vs 26-inch (559 mm) wheel stays inside its bounds', () => {
    const pressure20Inch = runAndCheck({
      bikeType: 'city',
      riderWeightKg: 100,
      wheel: { diameter: '20', tireWidthMm: 35, tubeType: 'tubes' },
    })
    const pressure26Inch = runAndCheck({
      bikeType: 'city',
      riderWeightKg: 100,
      wheel: { diameter: '26', tireWidthMm: 45, tubeType: 'tubes' },
    })

    assert.ok(
      pressure20Inch.front.bar > pressure26Inch.front.bar,
      `20" front ${pressure20Inch.front.bar} bar must be firmer than 26" ${pressure26Inch.front.bar} bar`,
    )
    assert.ok(
      pressure20Inch.rear.bar > pressure26Inch.rear.bar,
      `20" rear ${pressure20Inch.rear.bar} bar must be firmer than 26" ${pressure26Inch.rear.bar} bar`,
    )
  })

  // 3. Charles's Law: the riding target is temperature-independent, the advice is not.
  test('3. Temperature compensation (inflation 20 °C, ride −5 °C vs +25 °C)', () => {
    const setup = { bikeType: 'gravel', riderWeightKg: 100, surface: 'gravel_light' } as const
    const cold = runAndCheck({ ...setup, inflationTempC: 20, ridingTempC: -5 })
    const warm = runAndCheck({ ...setup, inflationTempC: 20, ridingTempC: 25 })

    assert.equal(
      cold.front.bar,
      warm.front.bar,
      'the riding target itself must not depend on the temperature',
    )
    assert.ok(
      cold.frontInflationBar !== undefined && cold.frontInflationBar > cold.front.bar,
      `a cold ride needs more shop pressure: ${cold.frontInflationBar} vs ${cold.front.bar} bar`,
    )
    assert.ok(
      warm.frontInflationBar !== undefined && warm.frontInflationBar <= warm.front.bar,
      `a warm ride needs no extra pressure: ${warm.frontInflationBar} vs ${warm.front.bar} bar`,
    )
    assert.ok(
      cold.frontInflationBar !== undefined &&
        warm.frontInflationBar !== undefined &&
        cold.frontInflationBar > warm.frontInflationBar,
      `cold advice ${cold.frontInflationBar} bar must exceed warm advice ${warm.frontInflationBar} bar`,
    )
    assert.equal(cold.hasSignificantTempDiff, true)
    assert.equal(warm.hasSignificantTempDiff, false)
  })

  // 4. Hookless bead: the hard 5.0 bar cap wins over the casing capacity.
  test('4. Hookless 5.0 bar hard cap enforcement', () => {
    const hooklessWheel: WheelOverride = {
      diameter: '700c',
      tireWidthMm: 28,
      tubeType: 'tubes',
      rimType: 'hookless',
    }
    const hookedWheel: WheelOverride = { ...hooklessWheel, rimType: 'hooked' }

    const hookless = runAndCheck({ bikeType: 'road', riderWeightKg: 130, wheel: hooklessWheel })
    const hooked = runAndCheck({ bikeType: 'road', riderWeightKg: 130, wheel: hookedWheel })

    assert.equal(
      effectiveMaximumPressureBar('road', buildWheel('road', hooklessWheel)),
      5,
      'a hookless rim is rated at the ETRTO 5.0 bar cap',
    )
    assert.equal(hookless.front.bar, 5, 'the hookless cap must clamp a 130 kg front wheel')
    assert.equal(hookless.rear.bar, 5, 'the hookless cap must clamp a 130 kg rear wheel')
    assert.equal(hookless.frontHooklessLimited, true)
    assert.equal(hookless.rearHooklessLimited, true)
    assert.ok(
      hooked.front.bar > hookless.front.bar,
      `the hooked rim of the same width keeps its ${hooked.front.bar} bar`,
    )
    assert.equal(hooked.frontHooklessLimited, false)
  })

  // 5. The contact-patch law is monotone in width: wider casing → softer tire.
  test('5. Monotonicity across tire widths (25 mm → 100 mm)', () => {
    const widthsMm = [25, 28, 35, 45, 60, 100]
    const pressures = widthsMm.map((tireWidthMm) =>
      runAndCheck({
        bikeType: 'road',
        riderWeightKg: 110,
        wheel: { tireWidthMm, tubeType: 'tubes' },
      }),
    )

    for (const [index, result] of pressures.entries()) {
      if (index === 0) {
        continue
      }
      const previous = pressures[index - 1]
      const tireWidthMm = widthsMm[index]
      const previousWidthMm = widthsMm[index - 1]
      assert.ok(
        result.front.bar < previous.front.bar,
        `front pressure must fall from ${previousWidthMm} mm to ${tireWidthMm} mm: ` +
          `${previous.front.bar} → ${result.front.bar} bar`,
      )
      assert.ok(
        result.rear.bar < previous.rear.bar,
        `rear pressure must fall from ${previousWidthMm} mm to ${tireWidthMm} mm: ` +
          `${previous.rear.bar} → ${result.rear.bar} bar`,
      )
    }
  })

  // 6. …and monotone in load: a heavier rider needs more pressure on both wheels.
  test('6. Monotonicity across rider weights (50 kg → 130 kg)', () => {
    const weightsKg = [50, 75, 100, 130]
    const pressures = weightsKg.map((riderWeightKg) =>
      runAndCheck({
        bikeType: 'gravel',
        riderWeightKg,
        surface: 'gravel_light',
        wheel: { tireWidthMm: 45 },
      }),
    )

    for (const [index, result] of pressures.entries()) {
      if (index === 0) {
        continue
      }
      const previous = pressures[index - 1]
      const weightKg = weightsKg[index]
      const previousWeightKg = weightsKg[index - 1]
      assert.ok(
        result.front.bar > previous.front.bar,
        `front pressure must rise from ${previousWeightKg} kg to ${weightKg} kg: ` +
          `${previous.front.bar} → ${result.front.bar} bar`,
      )
      assert.ok(
        result.rear.bar > previous.rear.bar,
        `rear pressure must rise from ${previousWeightKg} kg to ${weightKg} kg: ` +
          `${previous.rear.bar} → ${result.rear.bar} bar`,
      )
    }
  })

  // 7. Below the 18 mm engine floor every width is clamped to the floor.
  test('7. Edge case — minimum valid tire width (below the 18 mm floor)', () => {
    const setup = { bikeType: 'road', riderWeightKg: 75 } as const
    const atFloor = runAndCheck({ ...setup, wheel: { tireWidthMm: 18 } })
    const belowFloor = runAndCheck({ ...setup, wheel: { tireWidthMm: 15 } })

    assert.deepEqual(belowFloor, atFloor, 'widths under 18 mm must calculate as the 18 mm floor')
    assert.ok(
      atFloor.front.bar > 3,
      `the narrowest casing is a high-pressure one: ${atFloor.front.bar} bar`,
    )
  })

  // 8. The widest casing is a floatation tire: 2.0 bar capacity, 0.3 bar floor.
  test('8. Edge case — maximum valid tire width (120 mm floatation casing)', () => {
    const setup: StressSetup = {
      bikeType: 'fat',
      riderWeightKg: 110,
      surface: 'mud_snow_sand',
      wheel: { tireWidthMm: 120 },
    }
    const result = runAndCheck(setup)

    assert.equal(
      effectiveMaximumPressureBar('fat', buildWheel('fat', setup.wheel)),
      maximumPressureBar(120),
      'a 120 mm casing keeps the per-width floatation capacity',
    )
    assert.ok(
      result.front.bar < 4.5,
      `a 120 mm casing must stay far below a road pressure: ${result.front.bar} bar`,
    )
    assert.ok(
      result.front.bar >= minimumPressureBar(120, 'fat'),
      `a floatation casing keeps its 0.3 bar floor: ${result.front.bar} bar`,
    )
  })

  // 9. The 30 kg rider clamp keeps the lightest setup at the casing guardrail.
  test('9. Edge case — minimum rider weight (30 kg clamp)', () => {
    const wheel: WheelOverride = { tireWidthMm: 45 }
    const atClamp = runAndCheck({ bikeType: 'road', riderWeightKg: MIN_RIDER_WEIGHT_KG, wheel })
    const belowClamp = runAndCheck({ bikeType: 'road', riderWeightKg: 10, wheel })

    assert.deepEqual(belowClamp, atClamp, 'riders under 30 kg must calculate as the 30 kg clamp')
    assert.ok(
      atClamp.front.bar < 3.5,
      `the lightest rider stays soft: ${atClamp.front.bar} bar`,
    )
  })

  // 10. The 200 kg rider clamp tops out at the casing capacity of the width.
  test('10. Edge case — maximum rider weight (capacity ceiling and 200 kg clamp)', () => {
    const wheel: WheelOverride = { tireWidthMm: 25 }
    const heavy = runAndCheck({ bikeType: 'road', riderWeightKg: 150, wheel })
    const atClamp = runAndCheck({ bikeType: 'road', riderWeightKg: MAX_RIDER_WEIGHT_KG, wheel })
    const aboveClamp = runAndCheck({ bikeType: 'road', riderWeightKg: 500, wheel })

    assert.equal(
      heavy.front.bar,
      maximumPressureBar(25),
      'a 150 kg front wheel is held at the 8.5 bar capacity of a 25 mm casing',
    )
    assert.equal(heavy.maxWidthCeilingApplied, true, 'the casing ceiling must be reported')
    assert.deepEqual(aboveClamp, atClamp, 'riders over 200 kg must calculate as the 200 kg clamp')
  })

  // 11. Extreme cold: Charles's Law asks for noticeably more shop pressure.
  test('11. Edge case — extreme temperature (−30 °C ride)', () => {
    const cold = runAndCheck({
      bikeType: 'gravel',
      riderWeightKg: 75,
      surface: 'gravel_light',
      inflationTempC: 20,
      ridingTempC: -30,
    })
    const clampedCold = runAndCheck({
      bikeType: 'gravel',
      riderWeightKg: 75,
      surface: 'gravel_light',
      inflationTempC: 20,
      ridingTempC: TEMPERATURE_MIN_C - 40,
    })

    const ceilingBar = effectiveMaximumPressureBar('gravel', getDefaultWheelSpec('gravel'))

    assert.equal(cold.hasSignificantTempDiff, true)
    assert.ok(
      cold.frontInflationBar !== undefined && cold.frontInflationBar > cold.front.bar,
      `the cold-ride advice ${cold.frontInflationBar} bar must exceed the target ${cold.front.bar} bar`,
    )
    assert.ok(
      cold.frontInflationBar !== undefined && cold.frontInflationBar <= ceilingBar,
      `the cold-ride advice must keep the ${ceilingBar} bar casing ceiling`,
    )
    assert.deepEqual(
      clampedCold,
      runAndCheck({
        bikeType: 'gravel',
        riderWeightKg: 75,
        surface: 'gravel_light',
        inflationTempC: 20,
        ridingTempC: TEMPERATURE_MIN_C,
      }),
      `temperatures under ${TEMPERATURE_MIN_C} °C must calculate as the clamp`,
    )
  })

  // 12. Extreme heat: the same law asks for less pressure than the target.
  test('12. Edge case — extreme temperature (+40 °C ride)', () => {
    const hot = runAndCheck({
      bikeType: 'gravel',
      riderWeightKg: 75,
      surface: 'gravel_light',
      inflationTempC: 20,
      ridingTempC: 40,
    })

    assert.equal(hot.hasSignificantTempDiff, true)
    assert.ok(
      hot.frontInflationBar !== undefined && hot.frontInflationBar < hot.front.bar,
      `the warm-ride advice ${hot.frontInflationBar} bar must undercut the target ${hot.front.bar} bar`,
    )
    assert.ok(
      hot.frontInflationBar !== undefined && hot.frontInflationBar > 0,
      'a warm-ride advice must stay a positive gauge pressure',
    )
    assert.deepEqual(
      runAndCheck({
        bikeType: 'gravel',
        riderWeightKg: 75,
        surface: 'gravel_light',
        inflationTempC: 20,
        ridingTempC: TEMPERATURE_MAX_C + 50,
      }),
      runAndCheck({
        bikeType: 'gravel',
        riderWeightKg: 75,
        surface: 'gravel_light',
        inflationTempC: 20,
        ridingTempC: TEMPERATURE_MAX_C,
      }),
      `temperatures over ${TEMPERATURE_MAX_C} °C must calculate as the clamp`,
    )
  })

  // 13. v2.0 Step 15: the discipline label reaches the physics mainly through the
  // static axle split; v2.1 Step 16 added the single landing-impact exception for
  // the three jump disciplines, which this case deliberately does not include.
  test('13. A discipline changes the pressure only through the axle split', () => {
    // The full wheel is spelled out, so no discipline preset (rim profile, casing
    // class) can leak into the comparison.
    const wheel: WheelOverride = {
      diameter: '700c',
      tireWidthMm: 45,
      tubeType: 'tubeless',
      rimInnerWidthMm: 25,
      rimType: 'hooked',
      rimMaterial: 'alloy',
      casingType: 'standard',
    }
    const runDiscipline = (bikeType: BikeType): PressureResult =>
      runAndCheck({ bikeType, riderWeightKg: 85, surface: 'gravel_light', wheel })

    // Disciplines that share the same rider posture calculate the identical wheel:
    // a touring or cargo frame adds nothing of its own.
    const road = runDiscipline('road')
    assert.deepEqual(runDiscipline('touring'), road, 'a touring frame must not multiply the pressure')
    assert.deepEqual(runDiscipline('cargo'), road, 'a cargo frame must not multiply the pressure')

    // city / gravel / hardtail XC differ only by where the rider mass sits.
    const city = runDiscipline('city')
    const gravel = runDiscipline('gravel')
    const xc = runAndCheck({
      bikeType: 'mtb_xc',
      riderWeightKg: 85,
      surface: 'gravel_light',
      wheel,
      mtbSuspension: 'hardtail',
    })

    // Front share 0.448 (city) < 0.465 (gravel) < 0.470 (XC hardtail) orders the
    // fronts; the rear shares are the mirror image, and the rigid rear triangle
    // lifts the XC rear above both.
    assert.ok(
      city.front.bar <= gravel.front.bar && gravel.front.bar <= xc.front.bar,
      `the fronts must follow the front weight share: ${city.front.bar} / ${gravel.front.bar} / ${xc.front.bar}`,
    )
    assert.ok(
      xc.rear.bar >= city.rear.bar && city.rear.bar >= gravel.rear.bar,
      `the rears must be the mirror image: ${gravel.rear.bar} / ${city.rear.bar} / ${xc.rear.bar}`,
    )

    // And the whole spread stays a few per cent: one air chamber, one surface.
    const fronts = [city.front.bar, gravel.front.bar, xc.front.bar]
    const rears = [city.rear.bar, gravel.rear.bar, xc.rear.bar]
    const frontSpread = Math.max(...fronts) / Math.min(...fronts)
    const rearSpread = Math.max(...rears) / Math.min(...rears)
    assert.ok(
      frontSpread <= 1.06,
      `the discipline label may only move the front by a few percent, got ${frontSpread}`,
    )
    assert.ok(
      rearSpread <= 1.06,
      `the discipline label may only move the rear by a few percent, got ${rearSpread}`,
    )
  })

  // 14. v2.0 Step 15: the 20" minivelo balloon the unified curve has to serve
  // without any small-wheel or frame-type correction.
  test('14. 20" minivelo: 59.7 mm tubed balloon (85 + 14 kg + 2 kg, 24 mm rim)', () => {
    const balloon: WheelSpec = {
      diameter: '20',
      tireWidthMm: 59.7,
      tubeType: 'tubes',
      rimInnerWidthMm: 24,
      rimType: 'hooked',
      rimMaterial: 'alloy',
      casingType: 'standard',
    }
    const buildMinivelo = (front: WheelSpec, rear: WheelSpec): CalculationInput => ({
      riderWeightKg: 85,
      gearWeightKg: 2,
      surface: 'gravel_light',
      luggageDistribution: 'bikepacking',
      bike: { bikeType: 'city', bikeWeightKg: 14, frontWheel: front, rearWheel: rear },
      isProMode: true,
    })

    const input = buildMinivelo(balloon, { ...balloon })
    const result = calculateTirePressure(input)
    assertInsideSafetyWindow(result, input)

    // A 59.7 mm casing on a 20" wheel is a big, soft air chamber: ~1.9 bar front and
    // ~2.2 bar rear on hardpack gravel, far below the same rider on a 45 mm casing.
    assert.ok(
      result.front.bar >= 1.8 && result.front.bar <= 2.05,
      `the minivelo front must land at 1.80–2.05 bar, received ${result.front.bar} bar`,
    )
    assert.ok(
      result.rear.bar >= 2.0 && result.rear.bar <= 2.25,
      `the minivelo rear must land at 2.00–2.25 bar, received ${result.rear.bar} bar`,
    )
    assert.ok(result.rear.bar > result.front.bar, 'the rear balloon carries more load')

    // The same balloon tubeless is softer (the pinch-flat margin of a wide casing is
    // still worth ~8 % at 58 mm), and the 45 mm minivelo casing is measurably firmer.
    const tubelessBalloon: WheelSpec = { ...balloon, tubeType: 'tubeless' }
    const tubeless = calculateTirePressure(buildMinivelo(tubelessBalloon, { ...tubelessBalloon }))
    assert.ok(
      tubeless.front.bar < result.front.bar,
      `a tubeless balloon runs softer: ${tubeless.front.bar} vs ${result.front.bar} bar`,
    )

    const narrow: WheelSpec = { ...balloon, tireWidthMm: 45 }
    const narrowResult = calculateTirePressure(buildMinivelo(narrow, { ...narrow }))
    assert.ok(
      narrowResult.front.bar > result.front.bar,
      `a 45 mm minivelo casing runs firmer: ${narrowResult.front.bar} vs ${result.front.bar} bar`,
    )
  })
})

