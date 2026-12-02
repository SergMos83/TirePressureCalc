import {
  DEFAULT_INFLATION_TEMP_C,
  DEFAULT_RIDE_PRIORITY,
  DEFAULT_RIDING_TEMP_C,
  MAX_BIKE_WEIGHT_KG,
  MAX_LUGGAGE_WEIGHT_KG,
  MAX_RIDER_WEIGHT_KG,
  MIN_LUGGAGE_WEIGHT_KG,
  MIN_RIDER_WEIGHT_KG,
  TEMPERATURE_MAX_C,
  TEMPERATURE_MIN_C,
  getDefaultLuggageDistribution,
  normalizeLuggageDistribution,
} from '@/core/defaults'
import type {
  BikeType,
  CalculationInput,
  CasingType,
  LuggageDistribution,
  PressureResult,
  RidePriority,
  RimMaterial,
  SurfaceType,
  TubeType,
  WheelDiameter,
  WheelPressure,
  WheelSpec,
} from '@/types/calculator'

/**
 * Tire pressure calculation — non-linear air-volume physics engine.
 *
 * Pure module (see `.clinerules` §3): deterministic functions only — no React,
 * no DOM, no Telegram SDK, so it can be unit-tested in isolation.
 *
 * Model (SILCA / Wolf Tooth inspired), applied per axle with its own
 * `WheelSpec`:
 *
 *   1. axle load = (rider + bike) × discipline share + luggage × luggage share
 *      (the rider sits roughly where the discipline says, the luggage sits where
 *      the racks / bags put it, so a rear rack loads the rear wheel far more
 *      than a bikepacking setup of the same mass)
 *   2. `baseBar = axleKg × LOAD_COEFFICIENT × widthCurveFactor(effectiveWidth)`
 *      — the width factor comes from a piecewise-calibrated, log-log
 *      interpolated anchor table (`WIDTH_CURVE_ANCHORS`) instead of a single
 *      power law: the air volume of a tire grows roughly with its width² up to
 *      ~45 mm and then flattens out, so one exponent either under-inflates wide
 *      gravel/MTB casings or over-inflates fat tires. The interpolation is
 *      continuous and monotone, so no class boundary ever jumps
 *   3. `effectiveWidth = tireWidth + rim expansion` — a wider rim adds air volume
 *      (less pressure), a narrow rim pinches the casing (more pressure)
 *   4. tube / insert, discipline, surface, wheel diameter, rim material, casing
 *      and ride-priority multipliers (`comfort` 0.93×, `balance` 1.00×, `speed`
 *      1.07×); `speed` additionally drops the carbon-rim comfort discount on dry
 *      tarmac, because a stiff carbon wheel needs its full pressure there
 *   5. hard limits applied *after* every multiplier, so no priority can leave the
 *      safe window: an upper bound that is the lowest of the 9 bar engine
 *      ceiling, the hookless 5.0 bar cap and the casing capacity — the
 *      discipline window of `DISCIPLINE_PRESSURE_BOUNDS` for BMX (7.5 bar),
 *      cargo (4.5 bar) and folding (7.5 bar on 16", 5.5 bar on 20"), otherwise
 *      the per-width `maximumPressureBar(width)` (8.5 bar on 25 mm down to
 *      2.0 bar on 85 mm+); plus tiered lower guardrails — 1.1 bar for standard
 *      tires, 0.75 bar for plus tires (2.6"+), 0.3 bar for floatation (fat)
 *      tires, raised to the discipline floor (BMX 2.4, folding 2.5, cargo 2.0)
 *      where the casing needs to stay firmer
 *   6. Charles's Law: gauge pressure to set at the inflation temperature
 *
 * Every constant lives next to the code that uses it, so the model can be
 * tuned (or replaced with a per-tire table) without touching the UI.
 */

/** mmHg-free conversion factor: 1 bar = 14.5038 psi. */
const PSI_PER_BAR = 14.5038

/** Standard atmosphere in bar — gauge pressure is measured relative to it. */
const ATMOSPHERIC_PRESSURE_BAR = 1.01325

/** 0 °C in kelvin: gas laws work in absolute temperature. */
const KELVIN_OFFSET = 273.15

/** Never go below this load, otherwise light riders get unusable pressures. */
const MIN_TOTAL_WEIGHT_KG = 30

/** Narrowest tire width considered by the formula (limits pressure spikes). */
const MIN_TIRE_WIDTH_MM = 18

/** Nominal width from which a standard casing becomes a "plus" casing (2.6"). */
export const PLUS_TIRE_MIN_WIDTH_MM = 65

/** One anchor of the width→pressure curve: effective width (mm) and factor. */
interface WidthCurveAnchor {
  readonly widthMm: number
  readonly factor: number
}

/**
 * Piecewise-calibrated width → pressure curve (log-log interpolation).
 *
 * A single `(25 / width) ** 1.6` power law over-drops the pressure of the
 * 45–65 mm adventure-gravel / MTB air chamber: a 61 mm tire collapsed to
 * ~1.25 bar on tarmac where SRAM / Wolf Tooth / SILCA charts ask for ~1.7 bar,
 * because the air volume grows far slower once the casing is already wide.
 * The curve therefore follows the measured shape of those charts in five
 * classes and is interpolated in log-log space between the anchors — every
 * segment is a power law, so the result is continuous and monotone (a wider
 * tire never needs more pressure), with no step at a class boundary:
 *
 * - road / narrow (18–30 mm): steep, 25 mm keeps ~6.0 bar with tubes;
 * - classic gravel / city (30–45 mm): 40 mm tubeless lands on ~2.3 bar;
 * - wide gravel & MTB (45–65 mm): a smooth, gently flattening plateau that
 *   never cliffs — 47 mm ≈ 2.2 bar, 55 mm ≈ 2.0 bar and 61 mm ≈ 1.8 bar on
 *   tarmac (~1.5 bar on a trail) instead of collapsing on wide casings;
 * - MTB plus (65–87 mm): 3.5" (89 mm) ≈ 0.9 bar on a trail;
 * - fatbike (87–135 mm): 4.8" (120 mm) on snow ≈ 0.46 bar.
 *
 * The factors are relative to the 25 mm reference load coefficient below.
 */
const WIDTH_CURVE_ANCHORS: readonly WidthCurveAnchor[] = [
  { widthMm: 18, factor: 1.3 },
  { widthMm: 25, factor: 0.99 },
  { widthMm: 28, factor: 0.83 },
  { widthMm: 32, factor: 0.7 },
  { widthMm: 36, factor: 0.6 },
  { widthMm: 40, factor: 0.49 },
  { widthMm: 44, factor: 0.478 },
  { widthMm: 47, factor: 0.472 },
  { widthMm: 53, factor: 0.365 },
  { widthMm: 62, factor: 0.335 },
  { widthMm: 76, factor: 0.255 },
  { widthMm: 87, factor: 0.19 },
  { widthMm: 100, factor: 0.13 },
  { widthMm: 120, factor: 0.08 },
  { widthMm: 135, factor: 0.061 },
]

/** Load coefficient: 85 kg split 0.48 front on a 28 mm tire yields ~5.3 bar. */
const LOAD_COEFFICIENT_BAR_PER_KG = 0.1589

/** Upper safety limit of an ordinary bicycle tire, in bar. */
const MAX_PRESSURE_BAR = 9

/**
 * Lower guardrail for standard tires (`tireWidthMm < PLUS_TIRE_MIN_WIDTH_MM`).
 *
 * A wide gravel/MTB tire (55–61 mm) under a light rider (~55–60 kg) would
 * otherwise calculate below 1 bar, which is a rim-strike and tire-burping
 * hazard on a hooked bead: the casing bottoms out on impacts and a tubeless
 * tire can roll off the rim in a corner. 1.1 bar keeps the tire seated and the
 * rim protected while staying far below the "comfort" range of such a tire.
 */
export const MIN_STANDARD_PRESSURE_BAR = 1.1

/**
 * Lower guardrail for plus tires
 * (`PLUS_TIRE_MIN_WIDTH_MM <= tireWidthMm < FAT_TIRE_MIN_WIDTH_MM`).
 *
 * A 2.6"–3.3" casing carries enough air to run 0.75 bar without bottoming out,
 * so the standard 1.1 bar floor would over-inflate it on a light setup.
 */
export const MIN_PLUS_PRESSURE_BAR = 0.75

/**
 * Nominal width from which a tire counts as a floatation (fat) tire (3.4").
 *
 * Floatation tires are designed to run at very low pressure on snow and sand,
 * so neither the standard nor the plus floor applies to them.
 */
export const FAT_TIRE_MIN_WIDTH_MM = 85

/** Lower guardrail for floatation tires (`tireWidthMm >= FAT_TIRE_MIN_WIDTH_MM`). */
export const MIN_FAT_PRESSURE_BAR = 0.3

/** ETRTO hookless safety limit — never exceed it on a hookless bead. */
const HOOKLESS_MAX_PRESSURE_BAR = 5

/** One anchor of the width → pressure-capacity curve: width (mm) and bar. */
interface WidthPressureAnchor {
  readonly widthMm: number
  readonly bar: number
}

/**
 * Pressure capacity of a tire by nominal width (piecewise-linear anchors).
 *
 * A bicycle tire cannot simply be pumped to the model's global 9 bar ceiling:
 * the casing, the bead and the rim are rated for a pressure that falls sharply
 * with air volume. A 45 mm touring casing is typically rated ~5 bar, a 55–61 mm
 * MTB/gravel casing ~3.5–4 bar and a 4.8" floatation tire ~2 bar, while a 25 mm
 * road casing legitimately takes 8.5 bar. Without this ceiling a fully loaded
 * touring bike (155 kg system weight) produced ~7 bar on a 45 mm casing — inside
 * the 9 bar engine ceiling but far above the tire's own rating.
 *
 * The anchors are interpolated linearly in width, which keeps the curve
 * continuous and monotone (a wider tire never allows more pressure), and both
 * ends are flat: everything ≤ 25 mm shares 8.5 bar, everything ≥ 85 mm 2.0 bar.
 */
const MAX_WIDTH_PRESSURE_ANCHORS: readonly WidthPressureAnchor[] = [
  { widthMm: 25, bar: 8.5 },
  { widthMm: 28, bar: 7.5 },
  { widthMm: 32, bar: 7 },
  { widthMm: 40, bar: 5.5 },
  { widthMm: 45, bar: 5.2 },
  { widthMm: 50, bar: 4 },
  { widthMm: 55, bar: 3.8 },
  { widthMm: 61, bar: 3.8 },
  { widthMm: 85, bar: 2 },
]

/** Multiplier used when a value is missing at runtime (defensive lookup). */
const NEUTRAL_COEFFICIENT = 1

/** Temperature compensation triggers: gap between the two temperatures, cold ride. */
const SIGNIFICANT_TEMP_DIFF_C = 10
const COLD_RIDE_TEMP_C = 5

/** A foam insert / liner carries part of the load, so the casing needs less air. */
const INSERT_PRESSURE_MULTIPLIER = 0.9

/**
 * Rim-width expansion of the air volume.
 *
 * Every millimetre the inner rim width sits above the discipline's reference
 * width adds `0.1 mm` to the effective tire width, i.e. the rim is converted
 * into equivalent air volume. A 5 mm wider rim therefore runs ~3 % softer.
 */
const RIM_WIDTH_EXPANSION_SHARE = 0.1

/** Comfort goal: extra watts per kg of system weight, with a realistic floor. */
const COMFORT_WATT_FACTOR = 0.05
const MIN_COMFORT_WATT_DELTA = 2

/**
 * Static axle load distribution as a share of the (rider + bike) system weight.
 *
 * A TT/track position puts as much load on the front wheel as on the rear one,
 * while a city or folding bike sits more upright over the rear wheel.
 */
interface AxleDistribution {
  readonly front: number
  readonly rear: number
}

const AXLE_DISTRIBUTION: Record<BikeType, AxleDistribution> = {
  road: { front: 0.48, rear: 0.52 },
  tt: { front: 0.5, rear: 0.5 },
  track: { front: 0.5, rear: 0.5 },
  gravel: { front: 0.47, rear: 0.53 },
  cyclocross: { front: 0.47, rear: 0.53 },
  mtb_xc: { front: 0.47, rear: 0.53 },
  mtb_trail: { front: 0.465, rear: 0.535 },
  mtb_enduro: { front: 0.455, rear: 0.545 },
  // A downhill bike is ridden behind the bars, so the rear carries more mass.
  mtb_dh: { front: 0.45, rear: 0.55 },
  // Skatepark / pump track / dirt riding keeps the weight over the rear wheel.
  bmx_race: { front: 0.45, rear: 0.55 },
  bmx_park: { front: 0.45, rear: 0.55 },
  dirt: { front: 0.45, rear: 0.55 },
  fat: { front: 0.45, rear: 0.55 },
  folding: { front: 0.44, rear: 0.56 },
  city: { front: 0.44, rear: 0.56 },
  touring: { front: 0.45, rear: 0.55 },
  cargo: { front: 0.45, rear: 0.55 },
}

/**
 * Axle split of the luggage mass, independent of the rider split.
 *
 * Rear panniers sit almost entirely over the rear wheel, a front platform /
 * cargo box does the opposite, while bikepacking bags spread their load over
 * both axles (frame bag, handlebar roll, seat pack).
 */
const LUGGAGE_DISTRIBUTION_SPLITS: Record<LuggageDistribution, AxleDistribution> = {
  bikepacking: { front: 0.45, rear: 0.55 },
  rear_rack: { front: 0.1, rear: 0.9 },
  full_touring: { front: 0.35, rear: 0.65 },
  front_cargo: { front: 0.75, rear: 0.25 },
}

/** Tubeless runs ~10 % lower; the insert bonus is applied on top of this table. */
const TUBE_TYPE_COEFFICIENTS: Record<TubeType, number> = {
  tubes: 1,
  tubeless: 0.9,
  tubeless_insert: 0.9,
  tubular: 1.05,
}

const SURFACE_COEFFICIENTS: Record<SurfaceType, number> = {
  dry_asphalt: 1,
  // Wet tarmac loses grip, not air volume: a wide, low-pressure casing only
  // gives away a few percent, so the adjustment is a realistic −3 %.
  wet_asphalt: 0.97,
  gravel: 0.85,
  roots: 0.75,
  tarmac: 1,
  cobbles: 0.92,
  gravel_light: 0.9,
  gravel_rough: 0.82,
  // Rough MTB terrain: a wide, stiff casing absorbs the impacts itself, so it
  // keeps 82 % of the tarmac pressure instead of collapsing like a road tire.
  mtb_trail: 0.82,
  // Snow and sand need maximum floatation, otherwise the tire digs in.
  snow_sand: 0.65,
}

/**
 * Discipline character on top of the axle split.
 *
 * Trick/freestyle riding needs a hard casing for landings, so BMX race, park and
 * dirt run far higher pressure on 20" wheels (44 mm race BMX ≈ 5.1 bar front /
 * 6.2 bar rear, 60 mm park BMX ≈ 3.8 / 4.6 bar) than the same tire width on a
 * MTB — their reinforced casings are rated ~7.5 bar, see
 * `DISCIPLINE_PRESSURE_BOUNDS`. Cross-country is the app's everyday trail
 * baseline and sits within a few percent of `mtb_trail` (0.98 vs 1.00): the same
 * 55 mm casing on tarmac must not swing by more than ~4 % just because the frame
 * label changed, while `mtb_enduro` and `mtb_dh` trade pressure for grip,
 * cornering bite and impact absorption, in that order. A city
 * bike is the opposite of the MTB family: it runs its narrow 32–55 mm casings
 * hard against pinch flats and kerbs. A cargo bike is the other extreme: 20"
 * wheels under up to 200 kg rider + 150 kg cargo, where the load is already
 * enormous, so the factor keeps the result inside the tire's ~4.5 bar rating
 * instead of pinning the model at the safety ceiling.
 */
const BIKE_TYPE_COEFFICIENTS: Record<BikeType, number> = {
  road: 1,
  tt: 1.02,
  track: 1.04,
  gravel: 0.94,
  cyclocross: 0.96,
  mtb_xc: 0.98,
  mtb_trail: 1,
  mtb_enduro: 0.95,
  mtb_dh: 0.9,
  bmx_race: 1.56,
  bmx_park: 1.86,
  dirt: 1.95,
  fat: 1.43,
  folding: 0.97,
  city: 1.08,
  touring: 1,
  cargo: 0.45,
}

/**
 * Air volume behind the same tire width shrinks on smaller wheels, so they need
 * more pressure: a 16" wheel carries ~13.5 % more pressure than a 20" one at
 * equal width and load, 20" +9.7 %, 24" +6.6 % and 26" +4 % versus 29"/700c,
 * while the bonus 32" wheel runs ~5 % lower thanks to its noticeably larger
 * air chamber.
 */
const WHEEL_DIAMETER_COEFFICIENTS: Record<WheelDiameter, number> = {
  '16': 1.22,
  '20': 1.075,
  '24': 1.045,
  '26': 1.02,
  '650b': 1,
  '27.5': 1,
  '700c': 0.98,
  '29': 0.98,
  '32': 0.93,
}

/**
 * Per-discipline pressure window of the casings the discipline is built around.
 *
 * The width curve and the per-width capacity describe an ordinary tire, but the
 * casings of a few disciplines sit outside that envelope: BMX race/park tires
 * are reinforced for landings and rated ~7.5 bar even at 44–61 mm, heavy-duty
 * 20" cargo casings (Schwalbe Pick-Up class) are rated ~4.5 bar, and folding
 * tires are rated ~7.5 bar on the small 16" wheel but only ~5.5 bar on the 20"
 * balloon. Without these windows an ordinary 44 mm casing would be capped at
 * 5.2 bar and a 61 mm one at 3.8 bar, which is far too soft for a BMX landing or
 * a loaded cargo bike, and a light cargo/folding rider would calculate below
 * the pressure the casing needs to stay seated.
 *
 * Disciplines missing from the table keep the plain width-based bounds.
 */
interface DisciplinePressureBounds {
  /** Ceiling of the discipline's casings, in bar. */
  readonly ceilingBar?: number
  /** Ceiling of a specific wheel size, in bar (wins over `ceilingBar`). */
  readonly ceilingByDiameterBar?: Partial<Record<WheelDiameter, number>>
  /** Lowest pressure the discipline stays safe at, in bar. */
  readonly floorBar?: number
}

const DISCIPLINE_PRESSURE_BOUNDS: Partial<Record<BikeType, DisciplinePressureBounds>> = {
  bmx_race: { ceilingBar: 7.5, floorBar: 2.4 },
  bmx_park: { ceilingBar: 7.5, floorBar: 2.4 },
  cargo: { ceilingBar: 4.5, floorBar: 2 },
  // A Brompton-style 16" tire is rated far higher than the 20" balloon.
  folding: { ceilingBar: 5.5, ceilingByDiameterBar: { '16': 7.5 }, floorBar: 2.5 },
}

/** Carbon rims are radially stiffer, so the casing can run ~3.5 % softer. */
const RIM_MATERIAL_COEFFICIENTS: Record<RimMaterial, number> = {
  alloy: 1,
  carbon: 0.965,
}

/** Casing weave density (TPI): supple casings squirm at low pressure. */
const CASING_TYPE_COEFFICIENTS: Record<CasingType, number> = {
  race: 1.04,
  standard: 1,
  reinforced: 0.96,
}

/**
 * Three-position ride priority: comfort gives away rolling speed for compliance
 * and grip, balance is the neutral calibrated baseline, speed adds pressure for a
 * firm, fast-rolling casing.
 *
 * The multiplier is the last factor of `calculateWheelModel` and every floor and
 * ceiling is applied *after* it, so neither `comfort` nor `speed` can push a
 * wheel below its guardrail or above its casing / hookless / engine limit.
 */
const RIDE_PRIORITY_COEFFICIENTS: Record<RidePriority, number> = {
  comfort: 0.93,
  balance: 1,
  speed: 1.07,
}

/**
 * Dry, firm tarmac: the surfaces where a `'speed'` setup keeps full pressure.
 *
 * Smooth tarmac and dry asphalt are ridden at the same speeds and both reward a
 * stiff casing, so `speed` skips the carbon-rim comfort discount there.
 */
const DRY_TARMAC_SURFACES: readonly SurfaceType[] = ['tarmac', 'dry_asphalt']

/**
 * Reference inner rim width as a share of the tire width, per discipline.
 *
 * It encodes the rim width a tire of that width is normally built around
 * (road 19 mm under a 28 mm tire, gravel/MTB 0.6 × width, fat 80 mm under
 * 120 mm), so a stock setup stays neutral and only a deliberate deviation
 * changes the pressure.
 */
const RIM_WIDTH_REFERENCE_RATIOS: Record<BikeType, number> = {
  road: 0.68,
  tt: 0.76,
  track: 0.826,
  gravel: 0.6,
  cyclocross: 0.636,
  mtb_xc: 0.6,
  mtb_trail: 0.6,
  mtb_enduro: 0.6,
  mtb_dh: 0.6,
  bmx_race: 0.5,
  bmx_park: 0.4,
  dirt: 0.45,
  fat: 0.667,
  folding: 0.475,
  city: 0.475,
  touring: 0.467,
  cargo: 0.4545,
}

/** Axle loads of the setup in kg — the only input both wheels share. */
interface AxleLoads {
  readonly frontKg: number
  readonly rearKg: number
}

/** Everything about the ride that both wheels share. */
interface WheelContext {
  readonly bikeType: BikeType
  readonly surface: SurfaceType
  readonly ridePriority: RidePriority
}

/** One wheel after the physics, still unrounded. */
interface WheelModel {
  /** Riding target: inside the safety window and below every upper limit. */
  readonly targetBar: number
  /** Upper bound that applied here — the lowest of engine, hookless and width. */
  readonly maxBar: number
  /** The target had to be clamped to the hookless limit. */
  readonly hooklessLimited: boolean
  /** The target had to be clamped to the pressure capacity of its width. */
  readonly maxWidthCeilingApplied: boolean
}

/**
 * Converts a pressure in bar to psi, rounded to the nearest integer.
 * @example barToPsi(5.46) // 79
 */
export function barToPsi(bar: number): number {
  return Math.round(bar * PSI_PER_BAR)
}

/**
 * Calculates the recommended front and rear tire pressure for a bike setup.
 *
 * Both wheels are calculated independently from their own `WheelSpec` (width,
 * tube/insert, rim width and profile, casing) and from their own axle load,
 * sharing only the ride context (surface, discipline, riding goal).
 *
 * @param input Rider weight, bike setup, riding surface and optional extras.
 * @returns Pressure for both wheels in bar and psi, plus the Pro-mode
 *   diagnostics (hookless clamp flags, inflation pressure, comfort watts).
 */
export function calculateTirePressure(input: CalculationInput): PressureResult {
  const bikeType = input.bike.bikeType
  const axleLoads = calculateAxleLoads(input)
  const ridePriority = resolveRidePriority(input)

  const context: WheelContext = {
    bikeType,
    surface: input.surface,
    ridePriority,
  }

  const front = calculateWheelModel(input.bike.frontWheel, axleLoads.frontKg, context)
  const rear = calculateWheelModel(input.bike.rearWheel, axleLoads.rearKg, context)

  const inflationTempC = sanitizeTemperatureC(input.inflationTempC, DEFAULT_INFLATION_TEMP_C)
  const ridingTempC = sanitizeTemperatureC(input.ridingTempC, DEFAULT_RIDING_TEMP_C)
  const frontInflation = toInflationPressure(front, inflationTempC, ridingTempC)
  const rearInflation = toInflationPressure(rear, inflationTempC, ridingTempC)
  const totalWeightKg = axleLoads.frontKg + axleLoads.rearKg

  return {
    front: toWheelPressure(front),
    rear: toWheelPressure(rear),
    frontHooklessLimited: front.hooklessLimited,
    rearHooklessLimited: rear.hooklessLimited,
    frontMaxWidthCeilingApplied: front.maxWidthCeilingApplied,
    rearMaxWidthCeilingApplied: rear.maxWidthCeilingApplied,
    maxWidthCeilingApplied: front.maxWidthCeilingApplied || rear.maxWidthCeilingApplied,
    hasSignificantTempDiff:
      Math.abs(inflationTempC - ridingTempC) >= SIGNIFICANT_TEMP_DIFF_C ||
      ridingTempC <= COLD_RIDE_TEMP_C,
    frontInflationBar: frontInflation.bar,
    frontInflationPsi: frontInflation.psi,
    rearInflationBar: rearInflation.bar,
    rearInflationPsi: rearInflation.psi,
    comfortWattDelta: calculateComfortWattDelta(ridePriority, totalWeightKg),
  }
}

/**
 * Splits rider + bike and luggage over the two axles.
 *
 * The rider/bike mass follows the discipline's weight distribution, the luggage
 * follows `luggageDistribution` (rear rack, bikepacking, front cargo …), and the
 * two shares are summed per axle: this is what makes a rear rack raise the rear
 * pressure far more than a bikepacking setup of the same total mass.
 */
function calculateAxleLoads(input: CalculationInput): AxleLoads {
  const bikeType = input.bike.bikeType
  const riderAndBikeKg = Math.max(
    MIN_TOTAL_WEIGHT_KG,
    clamp(toFiniteNumber(input.riderWeightKg), MIN_RIDER_WEIGHT_KG, MAX_RIDER_WEIGHT_KG) +
      clamp(toFiniteNumber(input.bike.bikeWeightKg), 0, MAX_BIKE_WEIGHT_KG),
  )
  const luggageKg = clamp(
    toFiniteNumber(input.gearWeightKg),
    MIN_LUGGAGE_WEIGHT_KG,
    MAX_LUGGAGE_WEIGHT_KG,
  )

  const bikeSplit = AXLE_DISTRIBUTION[bikeType] ?? AXLE_DISTRIBUTION.road
  const luggageSplit = resolveLuggageSplit(input.luggageDistribution, bikeType)

  return {
    frontKg: riderAndBikeKg * bikeSplit.front + luggageKg * luggageSplit.front,
    rearKg: riderAndBikeKg * bikeSplit.rear + luggageKg * luggageSplit.rear,
  }
}

/** Unknown or missing distributions fall back to the discipline's default. */
function resolveLuggageSplit(
  luggageDistribution: LuggageDistribution | undefined,
  bikeType: BikeType,
): AxleDistribution {
  const normalized =
    normalizeLuggageDistribution(luggageDistribution) ?? getDefaultLuggageDistribution(bikeType)
  return LUGGAGE_DISTRIBUTION_SPLITS[normalized] ?? LUGGAGE_DISTRIBUTION_SPLITS.bikepacking
}

/**
 * Applies the whole model to a single wheel.
 *
 * The width term is `widthCurveFactor(effectiveWidth)`, a continuous,
 * monotone-log-linear interpolation over `WIDTH_CURVE_ANCHORS`: it reproduces
 * the shape of the SRAM / Wolf Tooth / SILCA charts across road, gravel, MTB,
 * plus and fat ranges instead of a single power law that flattens nothing.
 *
 * The result is then held between the discipline's (or the width tier's) lower
 * guardrail and the lowest of the engine, hookless and casing ceilings — see
 * `DISCIPLINE_PRESSURE_BOUNDS` and `maximumPressureBar()`. The ride-priority
 * multiplier is the last factor of the chain, i.e. every clamp below runs on the
 * final priority-adjusted value.
 */
function calculateWheelModel(
  spec: WheelSpec,
  axleLoadKg: number,
  context: WheelContext,
): WheelModel {
  const nominalWidthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(spec.tireWidthMm))
  const effectiveWidthMm = calculateEffectiveWidthMm(spec, context.bikeType)
  const isHookless = spec.rimType === 'hookless'

  const widthFactor = widthCurveFactor(effectiveWidthMm)
  const baseBar = axleLoadKg * LOAD_COEFFICIENT_BAR_PER_KG * widthFactor
  const adjustedBar =
    baseBar *
    tubeTypeCoefficient(spec.tubeType) *
    pickCoefficient(BIKE_TYPE_COEFFICIENTS, context.bikeType) *
    pickCoefficient(SURFACE_COEFFICIENTS, context.surface) *
    wheelDiameterFactor(spec.diameter) *
    rimMaterialFactor(spec.rimMaterial, context) *
    pickCoefficient(CASING_TYPE_COEFFICIENTS, spec.casingType) *
    pickCoefficient(RIDE_PRIORITY_COEFFICIENTS, context.ridePriority)

  const minBar = minimumPressureBar(nominalWidthMm, context.bikeType)
  const capacityBar = capacityCeilingBar(context.bikeType, spec)
  const engineBar = engineCeilingBar(isHookless)
  const maxBar = Math.min(engineBar, capacityBar)
  const finiteBar = Number.isFinite(adjustedBar) ? adjustedBar : minBar

  return {
    targetBar: clamp(finiteBar, minBar, maxBar),
    maxBar,
    hooklessLimited: isHookless && finiteBar > HOOKLESS_MAX_PRESSURE_BAR,
    // Only blame the casing capacity when it is the limit that actually binds: a
    // hookless bead that is stricter than the casing keeps its own flag.
    maxWidthCeilingApplied: finiteBar > capacityBar && capacityBar < engineBar,
  }
}

/**
 * Wheel-size factor of the pressure model.
 *
 * A smaller wheel holds less air at the same tire width, so it needs more
 * pressure: `16"` sits ~13.5 % above `20"`, which itself sits ~9.7 % above
 * `700c`/`29"`, while the bonus `32"` runs ~5 % below them.
 *
 * @example wheelDiameterFactor('16') // 1.22
 * @example wheelDiameterFactor('32') // 0.93
 */
export function wheelDiameterFactor(diameter: WheelDiameter): number {
  return pickCoefficient(WHEEL_DIAMETER_COEFFICIENTS, diameter)
}

/**
 * Upper pressure bound that applies to a wheel, in bar.
 *
 * It is the lowest of the 9 bar engine ceiling, the 5.0 bar ETRTO hookless cap
 * and the casing capacity — the discipline window of
 * `DISCIPLINE_PRESSURE_BOUNDS` (BMX 7.5 bar, cargo 4.5 bar, folding 7.5 bar on
 * 16" / 5.5 bar on 20") when the discipline has one, `maximumPressureBar()` of
 * its width otherwise. The result panel and the shared summary use it to report
 * the limit that was actually applied.
 */
export function effectiveMaximumPressureBar(bikeType: BikeType, wheel: WheelSpec): number {
  const engineBar = engineCeilingBar(wheel.rimType === 'hookless')
  return Math.min(engineBar, capacityCeilingBar(bikeType, wheel))
}

/** Hard engine ceiling: 9 bar, tightened to the 5.0 bar hookless bead cap. */
function engineCeilingBar(isHookless: boolean): number {
  return isHookless ? Math.min(MAX_PRESSURE_BAR, HOOKLESS_MAX_PRESSURE_BAR) : MAX_PRESSURE_BAR
}

/**
 * Casing capacity of a wheel: the discipline window of
 * `DISCIPLINE_PRESSURE_BOUNDS` (BMX, cargo, folding) or the per-width capacity
 * of `maximumPressureBar()`.
 *
 * A floatation casing always keeps the width capacity: disciplines are rated for
 * the tires they are normally built around, and a 100 mm tire cannot hold the
 * 4.5 bar a cargo bike is rated for.
 */
function capacityCeilingBar(bikeType: BikeType, wheel: WheelSpec): number {
  const widthCeilingBar = maximumPressureBar(wheel.tireWidthMm)
  const disciplineBar = disciplineCeilingBar(bikeType, wheel.diameter)
  if (disciplineBar === null || toFiniteNumber(wheel.tireWidthMm) >= FAT_TIRE_MIN_WIDTH_MM) {
    return widthCeilingBar
  }
  return disciplineBar
}

/** Discipline ceiling for a wheel size, `null` when the width anchors decide. */
function disciplineCeilingBar(bikeType: BikeType, diameter: WheelDiameter): number | null {
  const bounds = DISCIPLINE_PRESSURE_BOUNDS[bikeType]
  if (bounds === undefined) {
    return null
  }
  return bounds.ceilingByDiameterBar?.[diameter] ?? bounds.ceilingBar ?? null
}

/**
 * Width factor of the pressure curve at an effective air-chamber width.
 *
 * The anchors are interpolated in log-log space, so each segment is an exact
 * power law `(w1 / w) ** e` and the curve stays continuous and strictly
 * decreasing: a 1 mm width change never produces a pressure step. Widths
 * outside the table are extrapolated with the nearest segment, and a
 * degenerate width falls back to the narrowest anchor.
 */
function widthCurveFactor(effectiveWidthMm: number): number {
  const widthMm = Number.isFinite(effectiveWidthMm)
    ? Math.max(MIN_TIRE_WIDTH_MM, effectiveWidthMm)
    : MIN_TIRE_WIDTH_MM

  const lastIndex = WIDTH_CURVE_ANCHORS.length - 1
  for (let index = 0; index < lastIndex; index += 1) {
    const upper = WIDTH_CURVE_ANCHORS[index + 1]
    if (widthMm > upper.widthMm) {
      continue
    }
    const lower = WIDTH_CURVE_ANCHORS[index]
    const logSpan = Math.log(upper.widthMm) - Math.log(lower.widthMm)
    if (logSpan <= 0) {
      return upper.factor
    }
    const progress = (Math.log(widthMm) - Math.log(lower.widthMm)) / logSpan
    return lower.factor * Math.pow(upper.factor / lower.factor, clamp(progress, 0, 1))
  }

  const upperAnchor = WIDTH_CURVE_ANCHORS[lastIndex]
  const lowerAnchor = WIDTH_CURVE_ANCHORS[lastIndex - 1]
  const logSpan = Math.log(upperAnchor.widthMm) - Math.log(lowerAnchor.widthMm)
  if (logSpan <= 0) {
    return upperAnchor.factor
  }
  const progress = (Math.log(widthMm) - Math.log(lowerAnchor.widthMm)) / logSpan
  return lowerAnchor.factor * Math.pow(upperAnchor.factor / lowerAnchor.factor, progress)
}

/**
 * Lower guardrail for a tire width, per discipline.
 *
 * Standard casings are held at 1.1 bar against rim strikes and burping, plus
 * casings at 0.75 bar (enough air to survive impacts) and floatation tires at
 * 0.3 bar because they are ridden at very low pressure by design.
 *
 * A discipline whose casings need to stay firmer raises that floor: BMX 2.4 bar
 * (a soft 20" tire folds on a landing), cargo 2.0 bar (an unloaded cargo bike
 * still carries a heavy frame) and folding 2.5 bar. Floatation widths always
 * keep their own 0.3 bar guardrail — a 100 mm tire cannot be pumped to a cargo
 * floor without losing its footprint.
 *
 * @example minimumPressureBar(44, 'bmx_race') // 2.4
 * @example minimumPressureBar(70) // 0.75
 */
export function minimumPressureBar(nominalWidthMm: number, bikeType?: BikeType): number {
  const widthMm = toFiniteNumber(nominalWidthMm)
  const widthFloorBar = widthTierMinimumBar(widthMm)
  const disciplineFloorBar = disciplineMinimumBar(bikeType, widthMm)
  return disciplineFloorBar === null ? widthFloorBar : Math.max(widthFloorBar, disciplineFloorBar)
}

/** Width-tiered guardrail: 1.1 bar standard, 0.75 plus, 0.3 floatation. */
function widthTierMinimumBar(widthMm: number): number {
  if (widthMm >= FAT_TIRE_MIN_WIDTH_MM) {
    return MIN_FAT_PRESSURE_BAR
  }
  if (widthMm >= PLUS_TIRE_MIN_WIDTH_MM) {
    return MIN_PLUS_PRESSURE_BAR
  }
  return MIN_STANDARD_PRESSURE_BAR
}

/** Discipline floor, `null` when the width tier decides or the tire floats. */
function disciplineMinimumBar(bikeType: BikeType | undefined, widthMm: number): number | null {
  if (bikeType === undefined || widthMm >= FAT_TIRE_MIN_WIDTH_MM) {
    return null
  }
  return DISCIPLINE_PRESSURE_BOUNDS[bikeType]?.floorBar ?? null
}

/**
 * Upper pressure capacity of a tire of the given nominal width, in bar.
 *
 * The anchors of `MAX_WIDTH_PRESSURE_ANCHORS` are interpolated linearly in
 * width, so the curve is continuous and monotone (a wider casing never allows
 * more pressure) and the two ends are flat: `≤ 25 mm` → 8.5 bar, `≥ 85 mm`
 * (floatation) → 2.0 bar. The engine clamps every result and every inflation
 * recommendation to this value, so a heavy touring setup cannot push a 45 mm
 * casing past its ~5.2 bar rating and the UI can explain the clamp.
 *
 * This is the plain per-width capacity. A discipline whose casings are rated
 * differently (BMX, cargo, folding) replaces it through
 * `DISCIPLINE_PRESSURE_BOUNDS`; use `effectiveMaximumPressureBar()` to read the
 * limit that actually applies to a wheel.
 *
 * @example maximumPressureBar(25) // 8.5
 * @example maximumPressureBar(45) // 5.2
 * @example maximumPressureBar(61) // 3.8
 */
export function maximumPressureBar(widthMm: number): number {
  const width = toFiniteNumber(widthMm)
  const first = MAX_WIDTH_PRESSURE_ANCHORS[0]
  const lastIndex = MAX_WIDTH_PRESSURE_ANCHORS.length - 1
  const last = MAX_WIDTH_PRESSURE_ANCHORS[lastIndex]
  if (width <= first.widthMm) {
    return first.bar
  }
  if (width >= last.widthMm) {
    return last.bar
  }

  for (let index = 1; index <= lastIndex; index += 1) {
    const upper = MAX_WIDTH_PRESSURE_ANCHORS[index]
    if (width > upper.widthMm) {
      continue
    }
    const lower = MAX_WIDTH_PRESSURE_ANCHORS[index - 1]
    const span = upper.widthMm - lower.widthMm
    if (span <= 0) {
      return upper.bar
    }
    const progress = (width - lower.widthMm) / span
    return lower.bar + (upper.bar - lower.bar) * progress
  }

  return last.bar
}

/** Tubeless base coefficient plus the insert bonus when an insert is fitted. */
function tubeTypeCoefficient(tubeType: TubeType): number {
  const base = pickCoefficient(TUBE_TYPE_COEFFICIENTS, tubeType)
  return tubeType === 'tubeless_insert' ? base * INSERT_PRESSURE_MULTIPLIER : base
}

/**
 * Effective air-chamber width: the tire width expanded by the rim.
 *
 * A rim wider than the discipline's reference adds air volume, so the width
 * curve yields a lower pressure; a narrower rim pinches the casing. Without a
 * stored rim width the tire width is used unchanged, so legacy wheels keep
 * calculating instead of receiving a bogus correction.
 */
function calculateEffectiveWidthMm(spec: WheelSpec, bikeType: BikeType): number {
  const tireWidthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(spec.tireWidthMm))
  const rimInnerWidthMm = toFiniteNumber(spec.rimInnerWidthMm)
  if (rimInnerWidthMm <= 0) {
    return tireWidthMm
  }

  const referenceMm = pickCoefficient(RIM_WIDTH_REFERENCE_RATIOS, bikeType) * tireWidthMm
  const expandedMm = tireWidthMm + RIM_WIDTH_EXPANSION_SHARE * (rimInnerWidthMm - referenceMm)
  return Math.max(MIN_TIRE_WIDTH_MM, expandedMm)
}

/**
 * Charles's Law compensation: the gauge pressure to set while inflating at
 * `inflationTempC`, so that after warming/cooling down to `ridingTempC` the tire
 * ends up on the target:
 * `(P_target + P_atm) × T_inf / T_ride − P_atm`.
 *
 * The advice is capped at the same upper bound as the target itself (hookless
 * cap or per-width capacity), so "pump it harder before a cold ride" can never
 * exceed what the casing is rated for.
 */
function toInflationPressure(
  wheel: WheelModel,
  inflationTempC: number,
  ridingTempC: number,
): WheelPressure {
  const inflationKelvin = inflationTempC + KELVIN_OFFSET
  const ridingKelvin = ridingTempC + KELVIN_OFFSET
  const inflationBar =
    (wheel.targetBar + ATMOSPHERIC_PRESSURE_BAR) * (inflationKelvin / ridingKelvin) -
    ATMOSPHERIC_PRESSURE_BAR
  // A hookless bead is capped at every step, including the "pump it higher" advice.
  const cappedBar = Math.min(inflationBar, wheel.maxBar)
  return { bar: roundBar(cappedBar), psi: barToPsi(cappedBar) }
}

/**
 * Estimated extra watts of a comfort setup (`0` for the balance and speed
 * priorities): low pressure costs rolling efficiency.
 */
function calculateComfortWattDelta(ridePriority: RidePriority, totalWeightKg: number): number {
  if (ridePriority !== 'comfort') {
    return 0
  }
  return Math.max(MIN_COMFORT_WATT_DELTA, Math.round(totalWeightKg * COMFORT_WATT_FACTOR))
}

/**
 * Effective ride priority of a calculation.
 *
 * Basic mode always runs the neutral `balance` baseline, so a hidden `comfort`
 * or `speed` value (e.g. one carried over from a Pro-mode preset) can never leak
 * into the simple screen. Unknown or missing values are neutralized as well, so
 * presets stored before the toggle existed keep calculating.
 */
function resolveRidePriority(input: CalculationInput): RidePriority {
  if (input.isProMode !== true) {
    return DEFAULT_RIDE_PRIORITY
  }
  const ridePriority = input.ridePriority
  return ridePriority === 'comfort' || ridePriority === 'speed' || ridePriority === 'balance'
    ? ridePriority
    : DEFAULT_RIDE_PRIORITY
}

/**
 * Rim-stiffness multiplier of a wheel.
 *
 * A carbon rim is radially stiffer, so the casing can run ~3.5 % softer. That
 * discount is a comfort measure, though: in a `'speed'` setup on dry tarmac the
 * rider wants full pressure and sharp cornering, so the discount is bypassed and
 * the carbon wheel keeps its full tarmac stiffness.
 */
function rimMaterialFactor(rimMaterial: RimMaterial, context: WheelContext): number {
  if (context.ridePriority === 'speed' && isDryTarmac(context.surface)) {
    return NEUTRAL_COEFFICIENT
  }
  return pickCoefficient(RIM_MATERIAL_COEFFICIENTS, rimMaterial)
}

/** True for the firm, dry surfaces where a speed setup keeps full pressure. */
function isDryTarmac(surface: SurfaceType): boolean {
  return DRY_TARMAC_SURFACES.includes(surface)
}

/** Keeps the entered temperature finite and inside the plausible window. */
function sanitizeTemperatureC(temperatureC: number | undefined, fallbackC: number): number {
  if (temperatureC === undefined || !Number.isFinite(temperatureC)) {
    return fallbackC
  }
  return clamp(temperatureC, TEMPERATURE_MIN_C, TEMPERATURE_MAX_C)
}

/** Maps a wheel model to the rounded bar/psi pair. */
function toWheelPressure(wheel: WheelModel): WheelPressure {
  return { bar: roundBar(wheel.targetBar), psi: barToPsi(wheel.targetBar) }
}

/** 1 decimal above 1 bar; floatation pressures keep 2 decimals of resolution. */
function roundBar(value: number): number {
  const factor = Math.abs(value) < 1 ? 100 : 10
  return Math.round(value * factor) / factor
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function toFiniteNumber(value: number): number {
  return Number.isFinite(value) ? value : 0
}

function pickCoefficient<TKey extends string>(
  coefficients: Record<TKey, number>,
  key: TKey,
): number {
  return coefficients[key] ?? NEUTRAL_COEFFICIENT
}
