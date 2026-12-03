import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { calculateTirePressure, surfaceMultiplier } from '@/core/calculator'
import {
  DEFAULT_INPUT,
  SURFACE_TYPE_OPTIONS,
  getDefaultSurfaceType,
  getDefaultWheelSpec,
  normalizeSurface,
  resolveSurfaceType,
} from '@/core/defaults'
import { applyBikeType, hasUnsavedPresetChanges } from '@/core/inputState'
import type { BikeProfile, CalculationInput, PressureResult, SurfaceType } from '@/types/calculator'

/**
 * Surface vocabulary and the cobblestone regression suite.
 *
 * Three contracts are pinned here:
 *
 *   1. the UI offers exactly seven canonical surfaces (the ten overlapping
 *      Stage-1 / Pro-mode keys were merged), and every legacy key stored in a
 *      `user_data_v1` preset migrates onto one of them without losing the bike,
 *   2. the cobblestone multiplier of a wide casing never exceeds 0.96 and never
 *      reaches the dry-tarmac one, so a gravel tire on pavé is always ridden
 *      softer than on asphalt,
 *   3. a 45 mm gravel casing on `Брусчатка / Плитка` lands at ~1.6–1.85 bar
 *      instead of the ~2.4 bar it used to inherit from the old 0.98 plateau,
 *      and a cyclocross casing on its default mud surface stays at 1.6–2.0 bar.
 */

/** Complete input of a gravel setup with both wheels identical. */
function buildGravelInput(surface: SurfaceType, tireWidthMm = 45): CalculationInput {
  const wheel = { ...getDefaultWheelSpec('gravel'), tireWidthMm }
  return {
    riderWeightKg: 72.5,
    gearWeightKg: 0,
    surface,
    bike: { bikeType: 'gravel', bikeWeightKg: 0, frontWheel: wheel, rearWheel: { ...wheel } },
  }
}

/** Complete input of a cyclocross setup on the discipline's typical surface. */
function buildCyclocrossInput(tireWidthMm: number): CalculationInput {
  const wheel = { ...getDefaultWheelSpec('cyclocross'), tireWidthMm }
  return {
    riderWeightKg: 75,
    gearWeightKg: 0,
    surface: getDefaultSurfaceType('cyclocross'),
    bike: { bikeType: 'cyclocross', bikeWeightKg: 0, frontWheel: wheel, rearWheel: { ...wheel } },
  }
}

function expectBetween(value: number, min: number, max: number, label: string): void {
  assert.ok(
    value >= min && value <= max,
    `${label}: expected ${min}–${max} bar, received ${value} bar`,
  )
}

/** A preset stored by an earlier release: the surface key is still a raw string. */
type StoredBikeProfile = Omit<BikeProfile, 'surface'> & { readonly surface: string }

/** One legacy key and the canonical surface it has to become. */
interface SurfaceMigrationCase {
  readonly stored: string
  readonly canonical: SurfaceType
}

const SURFACE_MIGRATION_CASES: readonly SurfaceMigrationCase[] = [
  { stored: 'dry_asphalt', canonical: 'dry_asphalt' },
  { stored: 'tarmac', canonical: 'dry_asphalt' },
  { stored: 'wet_asphalt', canonical: 'wet_asphalt' },
  { stored: 'cobbles', canonical: 'cobbles' },
  { stored: 'gravel', canonical: 'gravel_light' },
  { stored: 'gravel_light', canonical: 'gravel_light' },
  { stored: 'gravel_rough', canonical: 'gravel_rough' },
  { stored: 'roots', canonical: 'mtb_trail' },
  { stored: 'mtb_trail', canonical: 'mtb_trail' },
  { stored: 'snow_sand', canonical: 'mud_snow_sand' },
  { stored: 'mud_snow_sand', canonical: 'mud_snow_sand' },
]


describe('canonical surface vocabulary', () => {
  test('offers the seven merged surfaces with the agreed Russian labels', () => {
    assert.deepEqual(
      SURFACE_TYPE_OPTIONS.map((option) => option.label),
      [
        'Сухой асфальт',
        'Мокрый асфальт',
        'Брусчатка / Плитка',
        'Лёгкий гравий / Грунт',
        'Грубый гравий',
        'МТБ трейл / Корни',
        'Грязь / Снег / Песок',
      ],
    )
    assert.deepEqual(
      SURFACE_TYPE_OPTIONS.map((option) => option.value),
      [
        'dry_asphalt',
        'wet_asphalt',
        'cobbles',
        'gravel_light',
        'gravel_rough',
        'mtb_trail',
        'mud_snow_sand',
      ],
    )
  })

  test('migrates every legacy surface key onto a canonical one', () => {
    for (const migrationCase of SURFACE_MIGRATION_CASES) {
      assert.equal(
        normalizeSurface(migrationCase.stored),
        migrationCase.canonical,
        `${migrationCase.stored} must become ${migrationCase.canonical}`,
      )
    }

    // Unknown and malformed values stay unknown, so the caller can fall back to
    // the discipline default instead of trusting the stored text.
    assert.equal(normalizeSurface('lava'), null)
    assert.equal(normalizeSurface(''), null)
    assert.equal(normalizeSurface(undefined), null)
    assert.equal(normalizeSurface(42), null)
    assert.equal(resolveSurfaceType('lava', 'gravel'), 'gravel_light')
    assert.equal(resolveSurfaceType(undefined, 'cyclocross'), 'mud_snow_sand')
  })
})

describe('surface migration of stored presets', () => {
  test('a legacy preset keeps its bike and stops looking modified', () => {
    // The wheel specs of a preset saved by an earlier release, with a legacy key.
    const storedBike: StoredBikeProfile = {
      id: 'legacy-mtb',
      name: 'Старый МТБ',
      bikeType: 'mtb_xc',
      bikeWeightKg: 12,
      frontWheel: getDefaultWheelSpec('mtb_xc'),
      rearWheel: getDefaultWheelSpec('mtb_xc'),
      riderWeightKg: 78,
      gearWeightKg: 0,
      surface: 'roots',
      isProMode: true,
      ridePriority: 'balance',
      inflationTempC: 20,
      ridingTempC: 20,
      estimateRimInflation: true,
    }

    // What `@/services/storage` hands to the app after `parseBikeProfile`.
    const migratedSurface = resolveSurfaceType(storedBike.surface, storedBike.bikeType)
    assert.equal(migratedSurface, 'mtb_trail')

    const preset: BikeProfile = { ...storedBike, surface: migratedSurface }
    const input: CalculationInput = {
      riderWeightKg: preset.riderWeightKg,
      gearWeightKg: preset.gearWeightKg,
      surface: preset.surface,
      bike: {
        bikeType: preset.bikeType,
        bikeWeightKg: preset.bikeWeightKg,
        frontWheel: { ...preset.frontWheel },
        rearWheel: { ...preset.rearWheel },
      },
      isProMode: true,
      ridePriority: 'balance',
      inflationTempC: 20,
      ridingTempC: 20,
    }
    assert.equal(
      hasUnsavedPresetChanges(input, preset),
      false,
      'a migrated surface must not look like an unsaved edit',
    )

    // The migrated preset still calculates a sane MTB pressure.
    const result = calculateTirePressure(input)
    assert.ok(result.front.bar > 1 && result.rear.bar > result.front.bar)
  })

  test('a discipline change adopts its typical surface but keeps a manual choice', () => {
    const road: CalculationInput = { ...DEFAULT_INPUT }
    assert.equal(getDefaultSurfaceType('cyclocross'), 'mud_snow_sand')
    assert.equal(getDefaultSurfaceType('mtb_xc'), 'mtb_trail')
    assert.equal(getDefaultSurfaceType('gravel'), 'gravel_light')
    assert.equal(getDefaultSurfaceType('fat'), 'mud_snow_sand')
    assert.equal(getDefaultSurfaceType('road'), 'dry_asphalt')
    assert.equal(getDefaultSurfaceType('city'), 'dry_asphalt')

    // The road default is still selected, so cyclocross brings its own surface.
    assert.equal(applyBikeType(road, 'cyclocross').surface, 'mud_snow_sand')
    // …and an MTB preset replaces the mud with trail.
    assert.equal(applyBikeType(applyBikeType(road, 'cyclocross'), 'mtb_xc').surface, 'mtb_trail')
    // A surface the rider picked by hand survives the switch.
    assert.equal(applyBikeType({ ...road, surface: 'wet_asphalt' }, 'gravel').surface, 'wet_asphalt')
  })
})
describe('cobblestones: the 45 mm gravel regression', () => {
  test('a wide casing never reaches the dry-tarmac multiplier on cobblestones', () => {
    for (const surface of SURFACE_TYPE_OPTIONS.map((option) => option.value)) {
      for (let widthMm = 18; widthMm <= 135; widthMm += 0.5) {
        const coefficient = surfaceMultiplier(surface, widthMm)
        assert.ok(
          coefficient <= 1 + 1e-9,
          `${surface} at ${widthMm} mm must never ask for more pressure than dry tarmac`,
        )
      }
    }

    // The hard cap of the wide-casing branch: 0.96 and strictly lower after that.
    assert.ok(Math.abs(surfaceMultiplier('cobbles', 34) - 0.96) < 1e-9, '0.96 at 34 mm')
    for (let widthMm = 34; widthMm <= 135; widthMm += 0.5) {
      assert.ok(
        surfaceMultiplier('cobbles', widthMm) <= 0.96 + 1e-9,
        `${widthMm} mm cobbles multiplier must stay at or below 0.96`,
      )
    }
    assert.ok(
      surfaceMultiplier('cobbles', 45) < surfaceMultiplier('cobbles', 34),
      'a 45 mm casing must run softer than the 34 mm plateau',
    )
  })

  test('gravel 45 mm on Брусчатка / Плитка lands at 1.6–1.85 bar, not 2.4 bar', () => {
    const cobbles: PressureResult = calculateTirePressure(buildGravelInput('cobbles'))
    const asphalt: PressureResult = calculateTirePressure(buildGravelInput('dry_asphalt'))

    // The bug: a 45 mm gravel casing used to inherit a ~0.98 multiplier and came
    // out at ~2.1 / 2.4 bar — i.e. its dry-tarmac pressure on cobblestones.
    expectBetween(asphalt.front.bar, 2.0, 2.2, 'dry asphalt front')
    expectBetween(asphalt.rear.bar, 2.3, 2.5, 'dry asphalt rear')

    expectBetween(cobbles.front.bar, 1.6, 1.85, 'cobbles front')
    expectBetween(cobbles.rear.bar, 1.6, 1.85, 'cobbles rear')

    // Strictly lower than dry tarmac on both wheels, and well below 2.4 bar.
    assert.ok(
      cobbles.front.bar < asphalt.front.bar - 0.2,
      `cobbles front ${cobbles.front.bar} bar must stay clearly below ${asphalt.front.bar} bar`,
    )
    assert.ok(
      cobbles.rear.bar < asphalt.rear.bar - 0.2,
      `cobbles rear ${cobbles.rear.bar} bar must stay clearly below ${asphalt.rear.bar} bar`,
    )
    assert.ok(cobbles.front.bar < 2.4 && cobbles.rear.bar < 2.4, 'the 2.4 bar result is gone')
    assert.ok(cobbles.front.psi < asphalt.front.psi, 'the psi output orders the same way')
    assert.ok(cobbles.rear.psi < asphalt.rear.psi)

    // The multiplier itself is the modelling reason, not a pressure clamp.
    assert.ok(Math.abs(surfaceMultiplier('cobbles', 45) - 0.78) < 1e-9, '0.78 at 45 mm')
  })

  test('a cyclocross casing on its default mud surface lands at 1.6–2.0 bar', () => {
    for (const tireWidthMm of [33, 35]) {
      const result = calculateTirePressure(buildCyclocrossInput(tireWidthMm))
      expectBetween(result.front.bar, 1.6, 2.0, `cyclocross ${tireWidthMm} mm front`)
      expectBetween(result.rear.bar, 1.6, 2.1, `cyclocross ${tireWidthMm} mm rear`)
      assert.ok(
        result.rear.bar > result.front.bar,
        `the rear casing of ${tireWidthMm} mm carries more load`,
      )
    }
  })
})


