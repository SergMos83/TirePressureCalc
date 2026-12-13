import { DEFAULT_PRO_SETTINGS, getDefaultMtbSuspension, getDefaultWheelSpec } from '@/core/defaults'
import type {
  BikeType,
  CalculationInput,
  LuggageDistribution,
  MtbSuspension,
  SurfaceType,
  TubeType,
  WheelDiameter,
  WheelSpec,
} from '@/types/calculator'

/**
 * Verified industry reference dataset (v2.0 Step 1).
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no Telegram SDK, no
 * runtime side effects. It only stores the published benchmark pressures of the
 * four charts the engine is calibrated against (SILCA, SRAM AXS, Wolf Tooth and
 * Frank Berto) together with the input that produced them, so the calibration
 * suite (`@/core/__tests__/referenceBenchmark.test.ts`) can measure the absolute
 * error of the engine instead of only pinning its own output.
 *
 * The engine is calibrated against these cases (`v2.0 Step 2`): the torus-volume
 * contact-patch core of `@/core/calculator` is tuned until every case lands
 * inside its `toleranceBar`, which `@/core/__tests__/referenceBenchmark.test.ts`
 * enforces per case together with the overall MAE ceiling.
 */

/** Industry chart a benchmark case was verified against. */
export type ReferenceSource = 'SILCA' | 'SRAM AXS' | 'Wolf Tooth' | 'Frank Berto'

/**
 * Legal window of a road / gravel benchmark, in bar.
 *
 * 0.15 bar is roughly ±3 % of a 5 bar road target and ±7 % of a 2.3 bar gravel
 * one — the smallest window the charts still agree on between releases.
 */
export const ROAD_GRAVEL_TOLERANCE_BAR = 0.15

/**
 * Legal window of an MTB / floatation benchmark, in bar.
 *
 * Wide casings are ridden at 0.4–1.6 bar, so the same relative accuracy means a
 * far smaller absolute window than on the road.
 */
export const MTB_FATBIKE_TOLERANCE_BAR = 0.1

/**
 * Legal window of a small-wheel (BMX / cargo) benchmark, in bar.
 *
 * A 20" casing runs at 2.5–5 bar, and its published class pressure is quoted as
 * a whole 0.5 bar band by the manufacturer (BMX race casings are listed at
 * 4.5–5.5 bar, heavy-duty 20" cargo casings at 2.5–3.5 bar), so ±0.20 bar is the
 * tightest window those sources actually support.
 */
export const SMALL_WHEEL_TOLERANCE_BAR = 0.2

/**
 * Tire + rim of a reference case (both wheels of a benchmark share one casing).
 *
 * Only the values that define the air chamber are required; the rim profile,
 * rim material and casing class fall back to the discipline preset of
 * `getDefaultWheelSpec()`, so a case never has to restate a default.
 */
export interface ReferenceWheelSetup {
  readonly diameter: WheelDiameter
  readonly tireWidthMm: number
  readonly tubeType: TubeType
  readonly rimInnerWidthMm: number
  readonly rimType?: WheelSpec['rimType']
  readonly rimMaterial?: WheelSpec['rimMaterial']
  readonly casingType?: WheelSpec['casingType']
}

/**
 * One verified industry benchmark: the ride the chart describes, the pressure
 * it publishes and how far the engine may deviate from it.
 *
 * `systemWeightKg` is the mass the charts quote — rider, bike and luggage
 * together. `toCalculationInput()` splits it into the engine's fields, so the
 * quoted number is stored exactly as published.
 */
export interface ReferenceBenchmarkCase {
  /** Stable identifier of the case (used by the benchmark table). */
  readonly id: string
  /** One-line description of the ride the chart describes. */
  readonly description: string
  /** Chart the expected pressures were verified against. */
  readonly source: ReferenceSource
  /** Total mass on the wheels quoted by the chart, in kg (rider + bike + load). */
  readonly systemWeightKg: number
  /**
   * Cargo mass already included in `systemWeightKg`, in kg (`0` = unladen).
   * It is routed through `luggageDistribution`, which is what makes a
   * bikepacking setup load the rear wheel more than the front one.
   */
  readonly gearWeightKg: number
  /** Where that cargo sits; `undefined` = unladen, no split needed. */
  readonly luggageDistribution?: LuggageDistribution
  readonly bikeType: BikeType
  /** Surface of the chart, mapped onto the closest `SurfaceType`. */
  readonly surface: SurfaceType
  /**
   * MTB frame type the chart describes. Cross-country charts were measured on a
   * hardtail, trail/enduro ones on a full-suspension bike; `undefined` means "use
   * the discipline default" (`getDefaultMtbSuspension()`), which is the same
   * choice, and non-MTB cases simply have no frame choice.
   */
  readonly mtbSuspension?: MtbSuspension
  /** Tire and rim of both wheels. */
  readonly wheel: ReferenceWheelSetup
  /** Published front pressure, in bar. */
  readonly expectedFrontBar: number
  /** Published rear pressure, in bar. */
  readonly expectedRearBar: number
  /** Accepted absolute deviation from the published numbers, in bar. */
  readonly toleranceBar: number
}

/**
 * The 14 verified reference cases (SILCA, SRAM AXS, Wolf Tooth, Frank Berto plus
 * the BMX and cargo class ratings), ordered road → gravel → bikepacking → MTB →
 * floatation → city → BMX → cargo.
 *
 * Surfaces are mapped onto the seven canonical `SurfaceType` values of the
 * engine: smooth pavement and worn/patched pavement → `'dry_asphalt'`, mixed
 * city pavement → `'wet_asphalt'` (the charts quote ~97 % of the tarmac
 * pressure there), hardpack gravel → `'gravel_light'`, loose gravel →
 * `'gravel_rough'`, plain gravel and dirt → `'gravel_light'`, dry trail/roots and
 * rocky trail → `'mtb_trail'`, soft snow/sand → `'mud_snow_sand'`.
 *
 * True cobblestones (`'cobbles'`) deliberately have no chart of their own: no
 * Paris–Roubaix cobble sector is part of the verified dataset, and the charts
 * that used to be mapped there measure *worn pavement*, which is why they are
 * now pinned to the tarmac-like surfaces whose pressure they actually publish.
 *
 * Two cases carry cargo (`gearWeightKg`): `bikepack_105` (bikepacking split) and
 * `cargo_loaded_140` (front + rear racks), while every other chart quotes an
 * unladen bike.
 */
export const REFERENCE_CASES: readonly ReferenceBenchmarkCase[] = [
  {
    id: 'road_race_75',
    description: '75 kg system, 28 mm tubeless on 21 mm rims, 700c, smooth pavement',
    source: 'SILCA',
    systemWeightKg: 75,
    gearWeightKg: 0,
    bikeType: 'road',
    surface: 'dry_asphalt',
    wheel: { diameter: '700c', tireWidthMm: 28, tubeType: 'tubeless', rimInnerWidthMm: 21 },
    expectedFrontBar: 4.7,
    expectedRearBar: 5,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'road_light_55',
    description: '55 kg light rider, 28 mm tubeless on 21 mm rims, 700c, smooth pavement',
    source: 'SILCA',
    systemWeightKg: 55,
    gearWeightKg: 0,
    bikeType: 'road',
    surface: 'dry_asphalt',
    wheel: { diameter: '700c', tireWidthMm: 28, tubeType: 'tubeless', rimInnerWidthMm: 21 },
    expectedFrontBar: 3.7,
    expectedRearBar: 4,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'road_endurance_85',
    description: '85 kg system, 32 mm tubeless on 23 mm rims, 700c, rough/worn pavement',
    source: 'SRAM AXS',
    systemWeightKg: 85,
    gearWeightKg: 0,
    bikeType: 'road',
    // SRAM's endurance chart is measured on worn / patched *pavement*, not on
    // true pavé: its pressure equals the engine's dry-tarmac one for a 32 mm
    // casing (that is why `cobbles` used to carry a 0.98 plateau). Now that
    // `cobbles` models real cobblestones — and runs a wide casing much softer —
    // the case is mapped onto the tarmac baseline it actually reproduces.
    surface: 'dry_asphalt',
    wheel: { diameter: '700c', tireWidthMm: 32, tubeType: 'tubeless', rimInnerWidthMm: 23 },
    expectedFrontBar: 4.1,
    expectedRearBar: 4.4,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'road_tubed_90',
    description: '90 kg system, 28 mm butyl tubed on 19 mm rims, 700c, smooth pavement',
    source: 'Frank Berto',
    systemWeightKg: 90,
    gearWeightKg: 0,
    bikeType: 'road',
    surface: 'dry_asphalt',
    wheel: { diameter: '700c', tireWidthMm: 28, tubeType: 'tubes', rimInnerWidthMm: 19 },
    expectedFrontBar: 5.3,
    expectedRearBar: 5.7,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'gravel_race_80',
    description: '80 kg system, 40 mm tubeless on 24 mm rims, 700c, hardpack gravel',
    source: 'SRAM AXS',
    systemWeightKg: 80,
    gearWeightKg: 0,
    bikeType: 'gravel',
    surface: 'gravel_light',
    wheel: { diameter: '700c', tireWidthMm: 40, tubeType: 'tubeless', rimInnerWidthMm: 24 },
    expectedFrontBar: 2.3,
    expectedRearBar: 2.5,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'gravel_rough_85',
    description: '85 kg system, 45 mm tubeless on 25 mm rims, 700c, loose/rough gravel',
    source: 'Wolf Tooth',
    systemWeightKg: 85,
    gearWeightKg: 0,
    bikeType: 'gravel',
    surface: 'gravel_rough',
    wheel: { diameter: '700c', tireWidthMm: 45, tubeType: 'tubeless', rimInnerWidthMm: 25 },
    expectedFrontBar: 1.9,
    expectedRearBar: 2.1,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'bikepack_105',
    description: '105 kg loaded system (12 kg rear/frame cargo), 45 mm tubeless, 700c, gravel',
    source: 'Wolf Tooth',
    systemWeightKg: 105,
    gearWeightKg: 12,
    luggageDistribution: 'bikepacking',
    bikeType: 'gravel',
    surface: 'gravel_light',
    wheel: { diameter: '700c', tireWidthMm: 45, tubeType: 'tubeless', rimInnerWidthMm: 25 },
    expectedFrontBar: 2.3,
    expectedRearBar: 2.7,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'xc_hardtail_78',
    description: '78 kg system, 57 mm (2.25") tubeless on 28 mm rims, 29", dry trail/roots',
    source: 'Wolf Tooth',
    systemWeightKg: 78,
    gearWeightKg: 0,
    bikeType: 'mtb_xc',
    surface: 'mtb_trail',
    mtbSuspension: 'hardtail',
    wheel: { diameter: '29', tireWidthMm: 57, tubeType: 'tubeless', rimInnerWidthMm: 28 },
    expectedFrontBar: 1.35,
    expectedRearBar: 1.5,
    toleranceBar: MTB_FATBIKE_TOLERANCE_BAR,
  },
  {
    id: 'trail_full_88',
    description: '88 kg system, 61 mm (2.4") tubeless on 30 mm rims, 29", rocky/roots trail',
    source: 'SRAM AXS',
    systemWeightKg: 88,
    gearWeightKg: 0,
    bikeType: 'mtb_trail',
    surface: 'mtb_trail',
    mtbSuspension: 'full_suspension',
    wheel: { diameter: '29', tireWidthMm: 61, tubeType: 'tubeless', rimInnerWidthMm: 30 },
    expectedFrontBar: 1.4,
    expectedRearBar: 1.6,
    toleranceBar: MTB_FATBIKE_TOLERANCE_BAR,
  },
  {
    id: 'enduro_insert_92',
    description: '92 kg system, 63 mm (2.5") tubeless with inserts, 30 mm rims, 29", rough trail',
    source: 'Wolf Tooth',
    systemWeightKg: 92,
    gearWeightKg: 0,
    bikeType: 'mtb_enduro',
    surface: 'mtb_trail',
    mtbSuspension: 'full_suspension',
    wheel: {
      diameter: '29',
      tireWidthMm: 63,
      tubeType: 'tubeless_insert',
      rimInnerWidthMm: 30,
    },
    expectedFrontBar: 1.3,
    expectedRearBar: 1.5,
    toleranceBar: MTB_FATBIKE_TOLERANCE_BAR,
  },
  {
    id: 'fatbike_snow_90',
    description: '90 kg system, 114 mm (4.5") tubeless on 80 mm rims, 26", soft snow/sand',
    source: 'SILCA',
    systemWeightKg: 90,
    gearWeightKg: 0,
    bikeType: 'fat',
    surface: 'mud_snow_sand',
    wheel: { diameter: '26', tireWidthMm: 114, tubeType: 'tubeless', rimInnerWidthMm: 80 },
    expectedFrontBar: 0.42,
    expectedRearBar: 0.48,
    toleranceBar: MTB_FATBIKE_TOLERANCE_BAR,
  },
  {
    id: 'city_commute_95',
    description: '95 kg system, 38 mm butyl tubed on 19 mm rims, 700c, mixed city pavement',
    source: 'Frank Berto',
    systemWeightKg: 95,
    gearWeightKg: 0,
    bikeType: 'city',
    // Mixed city pavement is ridden ~3 % below dry tarmac (worn, patchy, often
    // damp city asphalt) — exactly the `wet_asphalt` multiplier. True pavé is a
    // different surface now: `cobbles` runs a wide casing much softer.
    surface: 'wet_asphalt',
    wheel: { diameter: '700c', tireWidthMm: 38, tubeType: 'tubes', rimInnerWidthMm: 19 },
    expectedFrontBar: 3.3,
    expectedRearBar: 3.8,
    toleranceBar: ROAD_GRAVEL_TOLERANCE_BAR,
  },
  {
    id: 'bmx_race_80',
    description: '80 kg system, 44 mm (1.75") tubed on 24 mm rims, 20", smooth BMX track',
    source: 'SILCA',
    systemWeightKg: 80,
    gearWeightKg: 0,
    bikeType: 'bmx_race',
    surface: 'dry_asphalt',
    wheel: { diameter: '20', tireWidthMm: 44, tubeType: 'tubes', rimInnerWidthMm: 24 },
    expectedFrontBar: 4.6,
    expectedRearBar: 4.9,
    toleranceBar: SMALL_WHEEL_TOLERANCE_BAR,
  },
  {
    id: 'cargo_loaded_140',
    description:
      '140 kg loaded cargo bike (rider + 50 kg on front/rear racks), 55 mm (2.15") tubed on 25 mm rims, 20", mixed city pavement',
    source: 'Wolf Tooth',
    systemWeightKg: 140,
    gearWeightKg: 50,
    luggageDistribution: 'full_touring',
    bikeType: 'cargo',
    // Mixed city pavement of the Wolf Tooth cargo chart: ~3 % below dry tarmac,
    // i.e. the `wet_asphalt` multiplier (see `city_commute_95`). The heavy-duty
    // 20" casing rating of 4.5 bar stays a ceiling rather than the target.
    surface: 'wet_asphalt',
    wheel: { diameter: '20', tireWidthMm: 55, tubeType: 'tubes', rimInnerWidthMm: 25 },
    expectedFrontBar: 3,
    expectedRearBar: 3.6,
    toleranceBar: SMALL_WHEEL_TOLERANCE_BAR,
  },
]

/**
 * Maps a benchmark case onto the engine input.
 *
 * The quoted system weight is the mass the charts key off, so it becomes
 * `riderWeightKg` minus whatever cargo the case declares: `bikeWeightKg` stays
 * `0` (the engine only ever sums rider + bike + luggage) and `gearWeightKg` is
 * routed through the case's `luggageDistribution`. Both wheels share the case's
 * casing, and the Pro settings are the neutral defaults (balance priority, no
 * temperature compensation), so a case measures the physics alone.
 */
export function toCalculationInput(benchmarkCase: ReferenceBenchmarkCase): CalculationInput {
  const wheel = toWheelSpec(benchmarkCase.wheel, benchmarkCase.bikeType)
  return {
    riderWeightKg: benchmarkCase.systemWeightKg - benchmarkCase.gearWeightKg,
    gearWeightKg: benchmarkCase.gearWeightKg,
    surface: benchmarkCase.surface,
    luggageDistribution: benchmarkCase.luggageDistribution,
    // The chart's frame type; a non-MTB case resolves to `null` (no adjustment).
    mtbSuspension:
      benchmarkCase.mtbSuspension ??
      getDefaultMtbSuspension(benchmarkCase.bikeType) ??
      undefined,
    ...DEFAULT_PRO_SETTINGS,
    bike: {
      bikeType: benchmarkCase.bikeType,
      bikeWeightKg: 0,
      frontWheel: wheel,
      rearWheel: { ...wheel },
    },
  }
}

/** Case wheel patched onto the discipline preset (rim profile, material, casing). */
function toWheelSpec(wheel: ReferenceWheelSetup, bikeType: BikeType): WheelSpec {
  const preset = getDefaultWheelSpec(bikeType)
  return {
    diameter: wheel.diameter,
    tireWidthMm: wheel.tireWidthMm,
    tubeType: wheel.tubeType,
    rimInnerWidthMm: wheel.rimInnerWidthMm,
    rimType: wheel.rimType ?? preset.rimType,
    rimMaterial: wheel.rimMaterial ?? preset.rimMaterial,
    casingType: wheel.casingType ?? preset.casingType,
  }
}
