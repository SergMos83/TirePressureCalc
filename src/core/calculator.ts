import {
  DEFAULT_INFLATION_TEMP_C,
  DEFAULT_RIDING_GOAL,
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
  RidingGoal,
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
 *   2. `baseBar = axleKg × LOAD_COEFFICIENT × (REFERENCE_WIDTH / effectiveWidth) ** 1.6`
 *      — a power law instead of the old linear `1 / W`, because the air volume
 *      of a tire grows roughly with its width²: it keeps 28 mm road tires firm
 *      while 55 mm gravel/MTB and 120 mm fat tires land on realistic pressures
 *   3. `effectiveWidth = tireWidth + rim expansion` — a wider rim adds air volume
 *      (less pressure), a narrow rim pinches the casing (more pressure)
 *   4. tube / insert, discipline, surface, wheel diameter, rim material, casing
 *      and riding-goal multipliers
 *   5. hard limits: hookless 5.0 bar ceiling, a 1.1 bar floor for regular tires
 *      (rim-strike / burping guardrail) and a 0.3 bar floatation floor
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

/**
 * Anchoring width of the pressure curve.
 *
 * Every coefficient below is calibrated so that this width at the reference
 * load yields the reference pressure; the power law then scales from here.
 */
const REFERENCE_TIRE_WIDTH_MM = 25

/**
 * Non-linear air-volume exponent.
 *
 * A tire's air volume grows faster than its section width, so pressure has to
 * fall faster than `1 / W`: with `1.6` a 28 mm road tire keeps ~5.3 bar while a
 * 40 mm gravel tire lands on ~2.2 bar and a 120 mm fat tire on ~0.5 bar
 * (calibrated against SRAM / Silca pressure curves).
 */
const TIRE_VOLUME_EXPONENT = 1.6

/** Load coefficient: 85 kg split 0.48 front on a 28 mm tire yields ~5.3 bar. */
const LOAD_COEFFICIENT_BAR_PER_KG = 0.1589

/** Upper safety limit of an ordinary bicycle tire, in bar. */
const MAX_PRESSURE_BAR = 9

/**
 * Lower guardrail for every non-floatation tire.
 *
 * A wide gravel/MTB tire (55–57 mm) under a light rider (~55–60 kg) would
 * otherwise calculate below 1 bar, which is a rim-strike and tire-burping
 * hazard on a hooked bead: the casing bottoms out on impacts and a tubeless
 * tire can roll off the rim in a corner. 1.1 bar keeps the tire seated and the
 * rim protected while staying far below the "comfort" range of such a tire.
 */
export const MIN_STANDARD_PRESSURE_BAR = 1.1

/**
 * Nominal width from which a tire counts as a floatation (fat) tire.
 *
 * Floatation tires are designed to run at very low pressure on snow and sand,
 * so the standard 1.1 bar floor does not apply to them.
 */
export const FAT_TIRE_MIN_WIDTH_MM = 80

/** Lower guardrail for floatation tires (`tireWidthMm >= FAT_TIRE_MIN_WIDTH_MM`). */
export const MIN_FAT_PRESSURE_BAR = 0.3

/** ETRTO hookless safety limit — never exceed it on a hookless bead. */
const HOOKLESS_MAX_PRESSURE_BAR = 5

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
  wet_asphalt: 0.95,
  gravel: 0.85,
  roots: 0.75,
  tarmac: 1,
  cobbles: 0.92,
  gravel_light: 0.9,
  gravel_rough: 0.82,
  mtb_trail: 0.78,
  // Snow and sand need maximum floatation, otherwise the tire digs in.
  snow_sand: 0.65,
}

/**
 * Discipline character on top of the axle split.
 *
 * Trick/freestyle riding needs a hard casing for landings, so BMX race, park and
 * dirt run far higher pressure on 20" wheels (44 mm race BMX ≈ 4.8 bar, 60 mm
 * park BMX ≈ 3.5 bar) than the same tire width on a MTB. A cargo bike is the
 * opposite extreme: 20" wheels under up to 200 kg rider + 150 kg cargo, where
 * the load is already enormous, so the factor keeps the result inside the tire's
 * ~4.5 bar rating instead of pinning the model at the 9 bar safety ceiling.
 */
const BIKE_TYPE_COEFFICIENTS: Record<BikeType, number> = {
  road: 1,
  tt: 1.02,
  track: 1.04,
  gravel: 0.94,
  cyclocross: 0.96,
  mtb_xc: 0.94,
  mtb_trail: 0.95,
  mtb_enduro: 0.95,
  bmx_race: 1.77,
  bmx_park: 2.2,
  dirt: 1.95,
  fat: 1.43,
  folding: 0.97,
  city: 0.97,
  touring: 1,
  cargo: 0.45,
}

/**
 * Air volume behind the same tire width shrinks on smaller wheels, so they need
 * more pressure (+9.7 % for 20", +6.6 % for 24" versus 29"/700c) and a 32" wheel
 * slightly less (−3.6 %).
 */
const WHEEL_DIAMETER_COEFFICIENTS: Record<WheelDiameter, number> = {
  '20': 1.075,
  '24': 1.045,
  '26': 1.02,
  '650b': 1,
  '27.5': 1,
  '700c': 0.98,
  '29': 0.98,
  '32': 0.945,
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
 * Three-position riding goal: comfort gives away rolling speed for compliance
 * and grip, balance is the neutral baseline, speed adds pressure for a firm,
 * fast-rolling casing.
 */
const RIDING_GOAL_COEFFICIENTS: Record<RidingGoal, number> = {
  comfort: 0.93,
  balance: 1,
  speed: 1.05,
}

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
  readonly ridingGoal: RidingGoal
}

/** One wheel after the physics, still unrounded. */
interface WheelModel {
  /** Riding target: inside the safety window and below the rim limit. */
  readonly targetBar: number
  /** Upper bound that applied here (hookless 5.0 bar or the generic 9.0 bar). */
  readonly maxBar: number
  /** The target had to be clamped to the hookless limit. */
  readonly hooklessLimited: boolean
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
  const ridingGoal = normalizeRidingGoal(input.ridingGoal)

  const context: WheelContext = {
    bikeType,
    surface: input.surface,
    ridingGoal,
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
    hasSignificantTempDiff:
      Math.abs(inflationTempC - ridingTempC) >= SIGNIFICANT_TEMP_DIFF_C ||
      ridingTempC <= COLD_RIDE_TEMP_C,
    frontInflationBar: frontInflation.bar,
    frontInflationPsi: frontInflation.psi,
    rearInflationBar: rearInflation.bar,
    rearInflationPsi: rearInflation.psi,
    comfortWattDelta: calculateComfortWattDelta(ridingGoal, totalWeightKg),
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
 * The width term is the power law `(REFERENCE_WIDTH / effectiveWidth) ** 1.6`:
 * a wide tire carries far more air, so its pressure falls much faster than the
 * old linear `1 / W` did. That is what brings 55 mm and 120 mm tires onto
 * realistic numbers while keeping a 28 mm road tire firm.
 */
function calculateWheelModel(
  spec: WheelSpec,
  axleLoadKg: number,
  context: WheelContext,
): WheelModel {
  const nominalWidthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(spec.tireWidthMm))
  const effectiveWidthMm = calculateEffectiveWidthMm(spec, context.bikeType)
  const isHookless = spec.rimType === 'hookless'

  const widthFactor = Math.pow(REFERENCE_TIRE_WIDTH_MM / effectiveWidthMm, TIRE_VOLUME_EXPONENT)
  const baseBar = axleLoadKg * LOAD_COEFFICIENT_BAR_PER_KG * widthFactor
  const adjustedBar =
    baseBar *
    tubeTypeCoefficient(spec.tubeType) *
    pickCoefficient(BIKE_TYPE_COEFFICIENTS, context.bikeType) *
    pickCoefficient(SURFACE_COEFFICIENTS, context.surface) *
    pickCoefficient(WHEEL_DIAMETER_COEFFICIENTS, spec.diameter) *
    pickCoefficient(RIM_MATERIAL_COEFFICIENTS, spec.rimMaterial) *
    pickCoefficient(CASING_TYPE_COEFFICIENTS, spec.casingType) *
    pickCoefficient(RIDING_GOAL_COEFFICIENTS, context.ridingGoal)

  // Floatation tires legitimately run below the standard floor (fat bikes on snow);
  // every other tire is held at MIN_STANDARD_PRESSURE_BAR against rim strikes.
  const minBar =
    nominalWidthMm >= FAT_TIRE_MIN_WIDTH_MM ? MIN_FAT_PRESSURE_BAR : MIN_STANDARD_PRESSURE_BAR
  const maxBar = isHookless
    ? Math.min(MAX_PRESSURE_BAR, HOOKLESS_MAX_PRESSURE_BAR)
    : MAX_PRESSURE_BAR
  const finiteBar = Number.isFinite(adjustedBar) ? adjustedBar : minBar

  return {
    targetBar: clamp(finiteBar, minBar, maxBar),
    maxBar,
    hooklessLimited: isHookless && finiteBar > HOOKLESS_MAX_PRESSURE_BAR,
  }
}

/** Tubeless base coefficient plus the insert bonus when an insert is fitted. */
function tubeTypeCoefficient(tubeType: TubeType): number {
  const base = pickCoefficient(TUBE_TYPE_COEFFICIENTS, tubeType)
  return tubeType === 'tubeless_insert' ? base * INSERT_PRESSURE_MULTIPLIER : base
}

/**
 * Effective air-chamber width: the tire width expanded by the rim.
 *
 * A rim wider than the discipline's reference adds air volume, so the power law
 * yields a lower pressure; a narrower rim pinches the casing. Without a stored
 * rim width the tire width is used unchanged, so legacy wheels keep calculating
 * instead of receiving a bogus correction.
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
 * goals): low pressure costs rolling efficiency.
 */
function calculateComfortWattDelta(ridingGoal: RidingGoal, totalWeightKg: number): number {
  if (ridingGoal !== 'comfort') {
    return 0
  }
  return Math.max(MIN_COMFORT_WATT_DELTA, Math.round(totalWeightKg * COMFORT_WATT_FACTOR))
}

/**
 * An unknown or missing goal falls back to the neutral `balance` behaviour, so
 * presets stored before the three-position goal existed keep calculating.
 */
function normalizeRidingGoal(ridingGoal: RidingGoal | undefined): RidingGoal {
  return ridingGoal === 'comfort' || ridingGoal === 'speed' || ridingGoal === 'balance'
    ? ridingGoal
    : DEFAULT_RIDING_GOAL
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
