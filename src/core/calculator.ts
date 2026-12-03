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
  isMtbDiscipline,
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
 * Tire pressure calculation — torus-volume contact-patch physics engine (v2.0).
 *
 * Pure module (see `.clinerules` §3): deterministic functions only — no React,
 * no DOM, no Telegram SDK, so it can be unit-tested in isolation.
 *
 * Model (SILCA / SRAM AXS / Wolf Tooth inspired), applied per axle with its own
 * `WheelSpec`. It replaces the v1.0 width anchor table and the per-discipline
 * pressure multipliers with one continuous physical chain:
 *
 *   1. axle load = (rider + bike) × discipline front-weight ratio + luggage ×
 *      luggage share (the rider sits roughly where the discipline says, the
 *      luggage sits where the racks / bags put it, so a rear rack loads the rear
 *      wheel far more than a bikepacking setup of the same mass). An MTB setup
 *      that explicitly rides a hardtail adds the rigid-rear correction: the rear
 *      axle load grows by 6 % (no shock absorbs the impact) and the front-weight
 *      ratio moves 0.015 forward (steeper, XC-like geometry)
 *   2. effective air-chamber width `W_eff = W_nom + 0.42 × (W_rim − W_ref(W_nom))`
 *      — the ETRTO reference rim of a casing grows as a power law of its width
 *      (19 mm under 28 mm, 23 mm under 40 mm, 28.6 mm under 60 mm) and hands
 *      over linearly to the 80 mm rim of a 114 mm floatation tire. A wider rim
 *      therefore adds air volume (softer), a narrower one pinches the casing
 *      (firmer), and the correction is clamped to ±25 % of the nominal width so
 *      no extreme rim combination can invert or explode. The Pro-mode toggle
 *      `estimateRimInflation: false` (caliper-measured width) skips the term
 *      entirely and uses `W_eff = W_nom`; the resulting width of each wheel is
 *      returned as `effectiveFrontWidthMm` / `effectiveRearWidthMm`. The last
 *      15 mm of the power law are blended into the floatation line with a
 *      `smoothstep` over 55–70 mm, so both the value and its derivative stay
 *      continuous at the hand-off
 *   3. `P = K × L^0.68 / G(W_eff) × (622 / BSD)^β(W_eff)` — the base
 *      contact-patch law: the wheel load L (kg) and the air-chamber width W_eff
 *      (mm) of the torus set the target, the load exponent below one reflects
 *      the growing tire drop of a heavier rider (pressure rises sub-linearly
 *      with mass), and `G(W_eff)` is the volume-equivalent width of
 *      `WIDTH_VOLUME_ANCHORS`: a calibrated torus-volume curve that grows faster
 *      than the casing width, so a 60 mm tire runs soft on an MTB, a gravel or a
 *      minivelo alike without any per-discipline pressure factor
 *   4. `β(W_eff)` is the width-aware bead-seat exponent (`0.35` on narrow
 *      casings down to `0.15` on high-volume ones): a small wheel holds less air
 *      at an equal width, but a tall wide sidewall absorbs impacts itself, so
 *      the small-wheel penalty fades out as the air chamber grows
 *   5. tube type: a bell-shaped tubeless curve by air volume — a couple of per
 *      cent on a narrow road casing, ~16 % at the 38–48 mm gravel widths where
 *      removing the pinch flat really pays, tapering back to ~7 % on 60 mm+
 *      casings, where the volume already prevents pinch flats — plus the insert
 *      bonus
 *   6. surface, rim material, casing TPI and ride priority multipliers
 *      (`comfort` 0.93×, `balance` 1.00×, `speed` 1.07×); `speed` additionally
 *      drops the carbon-rim comfort discount on dry tarmac, because a stiff
 *      carbon wheel needs its full pressure there. Cobblestones, trail/roots and
 *      mud/snow/sand are width-dependent (`SURFACE_WIDTH_CURVES`): a road casing
 *      keeps its pressure on worn pavement, while a wide gravel casing on real
 *      pavé is ridden markedly softer — and no surface may ever ask for more
 *      pressure than dry tarmac. The jump disciplines (`bmx_race`, `bmx_park`,
 *      `dirt`) add their landing-impact multiplier
 *   7. hard limits applied *after* every multiplier, so no priority can leave the
 *      safe window: an upper bound that is the lowest of the 9 bar engine
 *      ceiling, the hookless 5.0 bar cap and the casing capacity — the
 *      discipline window of `DISCIPLINE_PRESSURE_BOUNDS` for BMX (7.5 bar),
 *      cargo (4.5 bar) and folding (7.5 bar on 16", 5.5 bar on 20"), otherwise
 *      the per-width `maximumPressureBar(width)` (8.5 bar on 25 mm down to
 *      2.0 bar on 85 mm+); plus tiered lower guardrails — 1.1 bar for standard
 *      tires, 0.75 bar for plus tires (2.6"+), 0.3 bar for floatation (fat)
 *      tires, raised to the discipline floor (BMX 2.4, folding 2.5, cargo 2.0)
 *      where the casing needs to stay firmer
 *   8. Charles's Law: gauge pressure to set at the inflation temperature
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

/**
 * Base contact-patch coefficient, in `bar · mm^β / kg^α`.
 *
 * Calibrated together with `LOAD_EXPONENT`, the torus volume curve
 * (`WIDTH_VOLUME_ANCHORS`), the width-aware BSD exponent, the torus rim geometry
 * and the bell-shaped tubeless curve against the 12 verified industry charts of
 * `@/core/referenceDataset` (SILCA, SRAM AXS, Wolf Tooth, Frank Berto);
 * `referenceBenchmark.test.ts` prints the resulting error table.
 */
const CONTACT_PATCH_COEFFICIENT_BAR = 11.858

/**
 * Bead seat diameter of every wheel designation, in mm (ETRTO).
 *
 * The air volume of a torus is proportional to the circumference of its centre
 * line, so an equal tire width holds less air on a smaller wheel: `622 / BSD`
 * scales the target pressure up smoothly for 650b, 26", 24", 20" and 16".
 */
const BEAD_SEAT_DIAMETER_MM: Record<WheelDiameter, number> = {
  '700c': 622,
  '32': 686,
  '29': 622,
  '650b': 584,
  '27.5': 584,
  '26': 559,
  '24': 507,
  '20': 406,
  '16': 349,
}

/** Reference bead seat diameter (700c / 29"): the volumetric term is 1 there. */
const REFERENCE_BSD_MM = 622

/**
 * Exponent of the volumetric wheel-size term on a narrow casing.
 *
 * The torus volume grows with the wheel circumference while the casing width
 * stays the same, so a small wheel needs proportionally more pressure: at 0.35 a
 * 20" wheel runs ~16 % above a 29"/700c one and the oversized 32" wheel ~3.5 %
 * below it. A sub-linear exponent (< 1) keeps the effect realistic, since a small
 * wheel also carries a shorter contact patch.
 */
const BSD_VOLUME_EXPONENT = 0.35

/**
 * Exponent of the same term on a high-volume casing (see
 * `BSD_EXPONENT_TAPER_*`).
 *
 * The volumetric advantage of a big wheel is not worth much on a fat casing: a
 * 60 mm+ sidewall is tall enough to absorb the impact itself, and a 20" balloon
 * tire rides the same as a 26" one. The exponent therefore fades to 0.15 as the
 * air chamber grows, so a wide minivelo casing is not punished twice.
 */
const BSD_VOLUME_EXPONENT_WIDE = 0.15

/** Effective widths over which the BSD exponent tapers to its wide value. */
const BSD_EXPONENT_TAPER_START_MM = 35
const BSD_EXPONENT_TAPER_END_MM = 55

/**
 * Width-aware bead-seat exponent: 0.35 on a narrow casing, 0.15 on a fat one.
 *
 * @example bsdVolumeExponent(28) // 0.35
 * @example bsdVolumeExponent(55) // 0.15
 */
function bsdVolumeExponent(effectiveWidthMm: number): number {
  const progress = smoothstep(
    (effectiveWidthMm - BSD_EXPONENT_TAPER_START_MM) /
      (BSD_EXPONENT_TAPER_END_MM - BSD_EXPONENT_TAPER_START_MM),
  )
  return BSD_VOLUME_EXPONENT + (BSD_VOLUME_EXPONENT_WIDE - BSD_VOLUME_EXPONENT) * progress
}


/** Nominal tire width whose ETRTO reference rim width is `REFERENCE_RIM_WIDTH_MM`. */
const REFERENCE_RIM_TIRE_WIDTH_MM = 28

/** ETRTO reference inner rim width of a 28 mm casing, in mm. */
const REFERENCE_RIM_WIDTH_MM = 19

/**
 * Exponent of the ETRTO reference rim width `W_ref ∝ W_nom^0.536`.
 *
 * A 19 mm rim under a 28 mm tire, 23 mm under 40 mm and 28.6 mm under 60 mm: the
 * reference rim grows slower than the casing, which is why a wide tire sits on a
 * proportionally narrower rim and gains more air volume per millimetre of width.
 */
const REFERENCE_RIM_WIDTH_EXPONENT = 0.536

/** Nominal width where the ETRTO table hands over to the floatation regime, in mm. */
const FAT_REFERENCE_TIRE_WIDTH_MM = 60

/** Nominal width of the reference floatation casing, in mm (4.5"). */
const FAT_TIRE_REFERENCE_WIDTH_MM = 114

/** ETRTO reference inner rim width of that floatation casing, in mm. */
const FAT_REFERENCE_RIM_WIDTH_MM = 80

/**
 * Width window over which the ETRTO power law is blended into the floatation
 * line, in mm.
 *
 * A hard switch at one width leaves a kink in `dW_ref / dW_nom`, which shows up
 * as a visible crease in the effective width around that casing size. Blending
 * the two branches over 15 mm with a `smoothstep` makes value *and* slope
 * continuous, while the floatation anchor at 114 mm keeps the line pinned.
 */
const REFERENCE_RIM_HANDOFF_START_MM = 55
const REFERENCE_RIM_HANDOFF_END_MM = 70

/**
 * Rim → air-chamber conversion of the effective width.
 *
 * Every millimetre the inner rim width sits above the ETRTO reference width of
 * the casing adds `0.42 mm` of effective air-chamber width (the casing becomes
 * rounder and wider), and a narrower rim pinches it by the same amount.
 */
const RIM_WIDTH_EXPANSION_SHARE = 0.42

/**
 * Limit of the rim correction, as a share of the nominal width (±25 %).
 *
 * A 25 mm tire on a 100 mm rim or an 85 mm tire on a 12 mm rim is not a real
 * combination; without the clamp the effective width could invert (go negative)
 * or explode, and the pressure with it.
 */
const RIM_WIDTH_EXPANSION_LIMIT_SHARE = 0.25

/**
 * One anchor of the torus-volume curve: nominal air-chamber width (mm) and the
 * volume-equivalent width (mm) the contact-patch law divides by.
 */
interface WidthVolumeAnchor {
  readonly widthMm: number
  readonly equivalentWidthMm: number
}

/**
 * Calibrated torus-volume width curve (`W_eff` → volume-equivalent width).
 *
 * A bicycle tire is a torus: its air chamber grows with the *square* of the
 * casing width while the contact patch only grows with the width itself, so the
 * pressure a casing needs falls faster than `1 / width` as it gets wider — and
 * much faster still in the floatation range, where the huge chamber carries the
 * load on its own. This one curve replaces both the v2.0 `WIDTH_EXPONENT = 1.0`
 * and the per-discipline pressure multipliers of v2.0: a 60 mm casing lands on
 * the same soft pressure whether the frame around it is an MTB, a gravel bike or
 * a 20" minivelo, because only the air chamber is asked.
 *
 * The anchors are calibrated against the 12 verified industry charts of
 * `@/core/referenceDataset` (see `referenceBenchmark.test.ts`), which pins the
 * road range to the plain `1 / width` law (`G = W` up to ~33 mm), the gravel and
 * city range to a slightly steeper slope, and the MTB / floatation range to the
 * steep volume-dominated one. They are interpolated in log–log space, so every
 * segment behaves like a local power law: continuous, strictly increasing, and
 * therefore never letting a wider casing need *more* pressure.
 */
const WIDTH_VOLUME_ANCHORS: readonly WidthVolumeAnchor[] = [
  { widthMm: 18, equivalentWidthMm: 18 },
  { widthMm: 28, equivalentWidthMm: 28 },
  { widthMm: 33, equivalentWidthMm: 33 },
  { widthMm: 36.6, equivalentWidthMm: 45.2 },
  { widthMm: 40.4, equivalentWidthMm: 45.4 },
  { widthMm: 45.2, equivalentWidthMm: 51.3 },
  { widthMm: 52, equivalentWidthMm: 56 },
  { widthMm: 57.1, equivalentWidthMm: 79.6 },
  { widthMm: 61.5, equivalentWidthMm: 79.9 },
  { widthMm: 63.3, equivalentWidthMm: 80.4 },
  { widthMm: 70, equivalentWidthMm: 87 },
  { widthMm: 85, equivalentWidthMm: 103 },
  { widthMm: 100, equivalentWidthMm: 148 },
  { widthMm: 114, equivalentWidthMm: 205 },
  { widthMm: 120, equivalentWidthMm: 224 },
]

/**
 * Volume-equivalent width of an air chamber, in mm (see `WIDTH_VOLUME_ANCHORS`).
 *
 * `G(W)` is looked up log–log: within a segment the divisor behaves like a power
 * law `G ∝ W^p`, so the curve is continuous and strictly increasing (a wider
 * casing always needs less pressure) and the anchors can be tuned per width
 * class without a kink in the pressure. Both ends are clamped: everything under
 * 18 mm and over 120 mm simply keeps the end slope.
 *
 * @example widthVolumeEquivalentMm(28) // 28
 * @example widthVolumeEquivalentMm(45.2) // 51.3
 * @example widthVolumeEquivalentMm(114) // 205
 */
function widthVolumeEquivalentMm(effectiveWidthMm: number): number {
  const widthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(effectiveWidthMm))
  const first = WIDTH_VOLUME_ANCHORS[0]
  const lastIndex = WIDTH_VOLUME_ANCHORS.length - 1
  const last = WIDTH_VOLUME_ANCHORS[lastIndex]
  if (widthMm <= first.widthMm) {
    return first.equivalentWidthMm
  }
  if (widthMm >= last.widthMm) {
    const exponent = volumeSegmentExponent(WIDTH_VOLUME_ANCHORS[lastIndex - 1], last)
    return last.equivalentWidthMm * Math.pow(widthMm / last.widthMm, exponent)
  }

  for (let index = 1; index <= lastIndex; index += 1) {
    const upper = WIDTH_VOLUME_ANCHORS[index]
    if (widthMm > upper.widthMm) {
      continue
    }
    const lower = WIDTH_VOLUME_ANCHORS[index - 1]
    const exponent = volumeSegmentExponent(lower, upper)
    return lower.equivalentWidthMm * Math.pow(widthMm / lower.widthMm, exponent)
  }

  return last.equivalentWidthMm
}

/** Local power-law exponent of one segment of the volume curve. */
function volumeSegmentExponent(lower: WidthVolumeAnchor, upper: WidthVolumeAnchor): number {
  if (upper.widthMm <= lower.widthMm) {
    return 1
  }
  return Math.log(upper.equivalentWidthMm / lower.equivalentWidthMm) /
    Math.log(upper.widthMm / lower.widthMm)
}


/**
 * Load exponent of the contact-patch law (`L^α`).
 *
 * A tire carries its share of the mass on a contact patch that both widens and
 * lengthens as the casing deflects, so the pressure needed for the same tire
 * drop grows slower than the mass: a 90 kg system asks ~10 % more than a 75 kg
 * one on the same casing (0.68 exponent) instead of the 20 % a linear load term
 * would demand — which is the light/heavy relation the published charts show.
 */
const LOAD_EXPONENT = 0.68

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
 * Rear-axle relief of a full-suspension frame.
 *
 * The published charts were measured on bikes with a working rear shock, which
 * takes a part of every impact before it reaches the casing: 5 % less dynamic load
 * on the rear wheel than a rigid rear triangle carries.
 */
const FULL_SUSPENSION_REAR_RELIEF = 0.05

/**
 * Rigid rear triangle of a hardtail — extra dynamic load on the rear wheel.
 *
 * Without a shock the whole impact of a bump reaches the casing, so the rear
 * wheel works `1 / (1 − 0.05) ≈ +5.3 %` harder than on the full-suspension
 * baseline the calibration charts were fitted to.
 */
const HARDTEIL_REAR_LOAD_FACTOR = 1 / (1 - FULL_SUSPENSION_REAR_RELIEF)

/**
 * Hardtail geometry — shift of the front-weight ratio toward the front wheel.
 *
 * A hardtail keeps the steeper, shorter XC front end, so `0.015` more of the
 * rider + bike mass sits on the front axle; together with the rear factor this
 * is the whole hardtail correction of the model.
 */
const HARDTEIL_FRONT_WEIGHT_SHIFT = 0.015

/** Comfort goal: extra watts per kg of system weight, with a realistic floor. */
const COMFORT_WATT_FACTOR = 0.05
const MIN_COMFORT_WATT_DELTA = 2

/**
 * Tubeless pressure discount at the narrow (road) end of the bell.
 *
 * The verified charts pin the narrow-road tubed → tubeless difference to a few
 * per cent only: SILCA asks 4.7 bar front for a 75 kg system on a 28 mm tubeless
 * casing while Frank Berto asks 5.3 bar for a 90 kg system on the same width
 * tubed — a larger discount would put both numbers out of the ±0.15 bar
 * benchmark window.
 */
const TUBELESS_NARROW_DISCOUNT = 0.02

/**
 * Peak tubeless discount of a gravel casing (38–48 mm).
 *
 * A wide tubeless casing removes the pinch-flat limit that forces a tubed setup
 * to stay hard, which is worth ~16 % against the same casing with a butyl tube —
 * the reason the curve is bell-shaped rather than monotone.
 */
const TUBELESS_PEAK_DISCOUNT = 0.16

/**
 * Tubeless discount left at 66 mm and beyond.
 *
 * A 66 mm+ casing carries enough air to survive a pinch flat with a tube too, so
 * most of the tubeless advantage is gone again and only ~7 % remains.
 */
const TUBELESS_WIDE_DISCOUNT = 0.07

/**
 * Effective widths of the bell: narrow end → peak plateau → wide end.
 *
 * The upper taper is deliberately stretched over `48 → 66 mm`: the tubed-relative
 * factor `1 − tubelessDiscount(W)` *rises* while the taper falls, and that rise
 * has to stay slower than the torus volume `G(W_eff)` of `WIDTH_VOLUME_ANCHORS`
 * grows. With the shorter `48 → 60 mm` taper the factor outpaced `G` around
 * 52–53 mm, so a wider casing was asked for marginally *more* pressure
 * (`dP/dW > 0`) — the inversion the strictly non-increasing width test pins.
 */
const TUBELESS_NARROW_END_MM = 30
const TUBELESS_PEAK_START_MM = 38
const TUBELESS_PEAK_END_MM = 48
const TUBELESS_WIDE_END_MM = 66

/**
 * Widths where the tubeless bell or the torus volume changes its behaviour.
 *
 * Both curves are smooth between these breakpoints, so they are the only places
 * where `(1 − discount(W)) / G(W)` can turn around — which is exactly what the
 * monotonicity guardrail below samples.
 */
const TUBELESS_GUARDRAIL_WIDTHS_MM: readonly number[] = [
  ...WIDTH_VOLUME_ANCHORS.map((anchor) => anchor.widthMm),
  TUBELESS_NARROW_END_MM,
  TUBELESS_PEAK_START_MM,
  TUBELESS_PEAK_END_MM,
  TUBELESS_WIDE_END_MM,
].sort((left, right) => left - right)


/** Tubulars keep their classic +5 %: the silk casing runs firmer. */
const TUBULAR_COEFFICIENT = 1.05

/**
 * Discipline weight profile of the torus model.
 *
 * `frontWeightRatio` is the static share of the rider + bike mass on the front
 * wheel — a TT/track position is nearly balanced, an upright city or folding bike
 * sits further back, a downhill bike hangs behind the bars. That ratio is the
 * *only* thing a discipline contributes to the pressure: the frame, the casing
 * class and the riding style no longer carry a pressure factor of their own, so a
 * 60 mm casing runs the same soft pressure whether it sits under an MTB, a gravel
 * bike or a minivelo. The single other frame effect is the MTB rear suspension,
 * which is modelled physically in `calculateAxleLoads` (a full-suspension frame
 * relieves the rear axle instead of a hardtail's rigid triangle).
 *
 * `impactFactor` is the second — and only — exception, and it is a *loading*
 * effect rather than a frame label: the three jump/landing disciplines spend most
 * of a run in the air and put the whole rider mass into the casing on every
 * landing, so their casings have to sit firmer than the axle load alone asks for
 * (BMX race tires are pumped to 4.5–5.5 bar on a 44 mm casing). Only `bmx_race`
 * is pinned by a verified chart: the `bmx_race_80` case (44 mm race casing,
 * 4.90 bar rear) calibrated its 1.35. The `bmx_park` (1.30) and `dirt` (1.28)
 * factors are *extrapolated* from that `bmx_race_80` calibration — one step lower
 * each, because a park/street landing rolls away on a wider casing and a dirt
 * jump is packed and smooth — so neither has a chart of its own. Every rolling
 * discipline keeps `1` and therefore pure axle-load physics.
 */
interface DisciplinePhysicsProfile {
  readonly frontWeightRatio: number
  /** Landing-impact multiplier of the casing pressure (`1` = axle load only). */
  readonly impactFactor: number
}

const DISCIPLINE_PHYSICS_PROFILES: Record<BikeType, DisciplinePhysicsProfile> = {
  road: { frontWeightRatio: 0.475, impactFactor: 1 },
  tt: { frontWeightRatio: 0.48, impactFactor: 1 },
  track: { frontWeightRatio: 0.49, impactFactor: 1 },
  gravel: { frontWeightRatio: 0.465, impactFactor: 1 },
  cyclocross: { frontWeightRatio: 0.465, impactFactor: 1 },
  mtb_xc: { frontWeightRatio: 0.455, impactFactor: 1 },
  mtb_trail: { frontWeightRatio: 0.455, impactFactor: 1 },
  mtb_enduro: { frontWeightRatio: 0.455, impactFactor: 1 },
  // A downhill bike is ridden behind the bars with a full-suspension rear.
  mtb_dh: { frontWeightRatio: 0.445, impactFactor: 1 },
  // Trick riding keeps the weight over the rear wheel and lands hard: the 44 mm
  // race casing of `bmx_race_80` closes on the published 4.90 bar rear only with
  // the full landing-impact multiplier, so the three gravity disciplines are the
  // only ones that carry it (calibrated against `@/core/referenceDataset`).
  bmx_race: { frontWeightRatio: 0.475, impactFactor: 1.35 },
  // Park / street landings are absorbed by a wider casing and rolled away, and
  // dirt jumps are packed and smooth, so both sit a step below the race case.
  bmx_park: { frontWeightRatio: 0.475, impactFactor: 1.3 },
  dirt: { frontWeightRatio: 0.47, impactFactor: 1.28 },
  fat: { frontWeightRatio: 0.455, impactFactor: 1 },
  folding: { frontWeightRatio: 0.425, impactFactor: 1 },
  // An upright commuter sits well behind the bottom bracket; the chart of the
  // 95 kg / 38 mm city case only closes at a 0.448 front share.
  city: { frontWeightRatio: 0.448, impactFactor: 1 },
  touring: { frontWeightRatio: 0.475, impactFactor: 1 },
  cargo: { frontWeightRatio: 0.475, impactFactor: 1 },
}

/** Front / rear share pair (used by the luggage distribution table). */
interface AxleDistribution {
  readonly front: number
  readonly rear: number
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

/**
 * Flat surface multipliers — the baseline of every surface whose multiplier does
 * not depend on the air-chamber width.
 *
 * The three width-dependent surfaces (`cobbles`, `mtb_trail`, `mud_snow_sand`)
 * are listed here with the value of their **wide-casing plateau**, which
 * `SURFACE_WIDTH_CURVES` reaches at the top of the width range: a narrow casing
 * gives away more pressure than these numbers.
 */
const SURFACE_COEFFICIENTS: Record<SurfaceType, number> = {
  dry_asphalt: 1,
  // Wet tarmac loses grip, not air volume: a wide, low-pressure casing only
  // gives away a few percent, so the adjustment is a realistic −3 %.
  wet_asphalt: 0.97,
  // True cobblestones (pavé) on a wide casing: the rider drops the pressure for
  // grip and comfort, so a 45 mm+ casing runs at 78 % of its tarmac pressure.
  // The 25–34 mm window of the curve below is the published worn-pavement one.
  cobbles: 0.78,
  // Light gravel / dirt: the merge point of the old `gravel` (0.85) and
  // `gravel_light` (0.90) coefficients.
  gravel_light: 0.88,
  gravel_rough: 0.82,
  // Dry trail / roots on a wide casing: it deflects around a root instead of
  // slamming into it, so it keeps most of its tarmac pressure.
  mtb_trail: 0.86,
  // Snow, sand and mud need maximum floatation, otherwise the tire digs in.
  mud_snow_sand: 0.65,
}

/** Dry, smooth tarmac — the reference multiplier no surface may exceed. */
const TARMAC_MULTIPLIER = SURFACE_COEFFICIENTS.dry_asphalt

/**
 * Air-chamber width from which the cobblestone multiplier is hard-capped, in mm.
 *
 * Above a ~34 mm casing the cobblestone multiplier must never come close to the
 * dry-tarmac one any more: a wide casing is exactly the case where the rider
 * lowers the pressure instead of keeping it.
 */
const COBBLES_WIDE_WIDTH_MM = 34

/** Hard ceiling of the cobblestone multiplier on a wide casing (≥ 34 mm). */
const COBBLES_WIDE_COEFFICIENT_CAP = 0.96

/**
 * One anchor of a surface width curve: air-chamber width (mm) and the multiplier
 * the surface asks for at that width.
 */
interface SurfaceWidthAnchor {
  readonly widthMm: number
  readonly coefficient: number
}

/**
 * Width curves of the surfaces whose punishment depends on the air chamber.
 *
 * A narrow casing has no air volume to absorb the punishment of a rough surface,
 * so a road rider runs it softer — that is what a Paris–Roubaix setup does. What
 * happens once the casing gets wide depends on the surface:
 *
 *   - `cobbles` — the 25 → 34 mm window is the published *worn / patched
 *     pavement* one (the SRAM AXS endurance and Frank Berto city charts ask
 *     essentially the tarmac pressure there), and above 34 mm the curve turns
 *     around: true pavé is ridden at a much lower pressure on a 40 mm+ casing
 *     (the rider wants grip and comfort, not a firm casing), down to 78 % of the
 *     tarmac target from 45 mm on. `COBBLES_WIDE_COEFFICIENT_CAP` hard-caps that
 *     branch at 0.96, so no future re-calibration can put a wide casing back on
 *     its tarmac pressure on cobblestones
 *   - `mtb_trail` — 25 → 48 mm relief rising to the 86 % plateau: a wide MTB
 *     casing deflects around a root instead of slamming into it
 *   - `mud_snow_sand` — a narrow casing gives away much more (52 % at 33 mm: mud
 *     is ridden almost at the rim on a cyclocross tubular) while a floatation
 *     casing keeps the 65 % its manufacturer designs for snow and sand
 *
 * Every segment is a `smoothstep`, so the curves are C¹ and no width boundary
 * produces a pressure step. Below the first anchor and above the last one the
 * curve is flat.
 */
const SURFACE_WIDTH_CURVES: Partial<Record<SurfaceType, readonly SurfaceWidthAnchor[]>> = {
  cobbles: [
    { widthMm: 25, coefficient: 0.84 },
    { widthMm: 34, coefficient: 0.96 },
    // A wide gravel / MTB casing on real pavé runs markedly softer.
    { widthMm: 45, coefficient: 0.78 },
  ],
  mtb_trail: [
    { widthMm: 25, coefficient: 0.76 },
    { widthMm: 48, coefficient: 0.86 },
  ],
  mud_snow_sand: [
    { widthMm: 33, coefficient: 0.52 },
    { widthMm: 65, coefficient: 0.65 },
  ],
}

/**
 * Surface multiplier of an effective air-chamber width.
 *
 * Width-dependent surfaces follow their `SURFACE_WIDTH_CURVES` curve, everything
 * else takes the flat `SURFACE_COEFFICIENTS` value. Whatever the surface, the
 * result never exceeds the dry-tarmac multiplier (1.00), so no surface can ever
 * ask for more pressure than smooth dry asphalt — and on a wide casing (≥ 34 mm)
 * cobblestones are additionally capped at `COBBLES_WIDE_COEFFICIENT_CAP`.
 *
 * @example surfaceMultiplier('cobbles', 26) // 0.84 (narrow road casing)
 * @example surfaceMultiplier('cobbles', 34) // 0.96 (worn-pavement plateau)
 * @example surfaceMultiplier('cobbles', 45) // 0.78 (wide gravel casing on pavé)
 * @example surfaceMultiplier('mtb_trail', 25) // 0.76
 * @example surfaceMultiplier('gravel_rough', 40) // 0.82 (flat surface)
 */
export function surfaceMultiplier(surface: SurfaceType, effectiveWidthMm: number): number {
  const curve = SURFACE_WIDTH_CURVES[surface]
  const coefficient =
    curve === undefined
      ? pickCoefficient(SURFACE_COEFFICIENTS, surface)
      : interpolateSurfaceCurve(curve, effectiveWidthMm)
  return Math.min(capSurfaceMultiplier(surface, effectiveWidthMm, coefficient), TARMAC_MULTIPLIER)
}

/**
 * Piecewise smoothstep interpolation of a surface width curve.
 *
 * Below the first anchor and above the last one the curve is flat, so the relief
 * of a 20 mm casing is never extrapolated past its calibrated end.
 */
function interpolateSurfaceCurve(
  anchors: readonly SurfaceWidthAnchor[],
  effectiveWidthMm: number,
): number {
  const first = anchors[0]
  const lastIndex = anchors.length - 1
  const last = anchors[lastIndex]
  if (effectiveWidthMm <= first.widthMm) {
    return first.coefficient
  }
  if (effectiveWidthMm >= last.widthMm) {
    return last.coefficient
  }

  for (let index = 1; index <= lastIndex; index += 1) {
    const upper = anchors[index]
    if (effectiveWidthMm > upper.widthMm) {
      continue
    }
    const lower = anchors[index - 1]
    const span = upper.widthMm - lower.widthMm
    if (span <= 0) {
      return upper.coefficient
    }
    const progress = smoothstep((effectiveWidthMm - lower.widthMm) / span)
    return lower.coefficient + (upper.coefficient - lower.coefficient) * progress
  }

  return last.coefficient
}

/**
 * Hard ceiling of the cobblestone multiplier on a wide casing.
 *
 * The multiplier of a ≥ 34 mm casing must never come close to the tarmac one, so
 * even a re-tuned `cobbles` curve is capped at 0.96 from that width on: gravel
 * tires on cobblestones stay clearly softer than on dry asphalt.
 */
function capSurfaceMultiplier(
  surface: SurfaceType,
  effectiveWidthMm: number,
  coefficient: number,
): number {
  if (surface !== 'cobbles' || effectiveWidthMm < COBBLES_WIDE_WIDTH_MM) {
    return coefficient
  }
  return Math.min(coefficient, COBBLES_WIDE_COEFFICIENT_CAP)
}

/**
 * Per-discipline pressure window of the casings the discipline is built around.
 *
 * The torus contact-patch law and the per-width capacity describe an ordinary
 * tire, but the casings of a few disciplines sit outside that envelope: BMX race
 * and park tires are reinforced for landings and rated ~7.5 bar even at 44–61 mm,
 * heavy-duty 20" cargo casings (Schwalbe Pick-Up class) are rated ~4.5 bar, and
 * folding tires are rated ~7.5 bar on the small 16" wheel but only ~5.5 bar on
 * the 20" balloon. Without these windows an ordinary 44 mm casing would be
 * capped at 5.2 bar and a 61 mm one at 3.8 bar, which is far too soft for a BMX
 * landing or a loaded cargo bike, and a light cargo/folding rider would calculate
 * below the pressure the casing needs to stay seated.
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
 * Dry, firm tarmac: the surface where a `'speed'` setup keeps full pressure.
 *
 * Smooth dry asphalt is the only surface ridden at full pressure, so `speed`
 * skips the carbon-rim comfort discount there.
 */
const DRY_TARMAC_SURFACES: readonly SurfaceType[] = ['dry_asphalt']

/**
 * Hermite smoothstep of a clamped 0…1 progress: S-curve without corners.
 *
 * Used where a parameter transitions between two regimes (the tubeless discount
 * by air volume), so no width boundary ever produces a pressure step.
 */
function smoothstep(progress: number): number {
  const clamped = clamp(progress, 0, 1)
  return clamped * clamped * (3 - 2 * clamped)
}

/**
 * Physics profile of a discipline (falls back to the road profile).
 *
 * Unknown or legacy labels must never break a calculation, so a missing entry
 * resolves to the rigid road baseline — the same defensive lookup the rest of
 * the engine uses.
 */
function resolveDisciplineProfile(bikeType: BikeType): DisciplinePhysicsProfile {
  return DISCIPLINE_PHYSICS_PROFILES[bikeType] ?? DISCIPLINE_PHYSICS_PROFILES.road
}

/**
 * Landing-impact multiplier of a discipline (`1` = pure axle-load physics).
 *
 * Exposed for the tests and for any caller that wants to explain why a BMX or
 * dirt setup sits firmer: only `bmx_race`, `bmx_park` and `dirt` are above 1.
 *
 * @example disciplineImpactFactor('bmx_race') // 1.35
 * @example disciplineImpactFactor('road') // 1
 */
export function disciplineImpactFactor(bikeType: BikeType): number {
  return resolveDisciplineProfile(bikeType).impactFactor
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
  /**
   * Landing-impact multiplier of the discipline (see
   * `DISCIPLINE_PHYSICS_PROFILES`): `1` for every rolling discipline, `> 1` for
   * the three jump disciplines.
   */
  readonly impactFactor: number
  /**
   * Whether the rim-width correction applies. `false` is the caliper-measured
   * mode: the entered tire width already is the width of the mounted casing, so
   * `W_eff = W_nom` and the rim width no longer changes the air volume.
   */
  readonly estimateRimInflation: boolean
}

/** One wheel after the physics, still unrounded. */
interface WheelModel {
  /** Riding target: inside the safety window and below every upper limit. */
  readonly targetBar: number
  /** Upper bound that applied here — the lowest of engine, hookless and width. */
  readonly maxBar: number
  /** Effective air-chamber width the pressure was calculated from, in mm. */
  readonly effectiveWidthMm: number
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
 *   diagnostics (hookless clamp flags, inflation pressure, comfort watts, the
 *   effective inflated width of each wheel).
 */
export function calculateTirePressure(input: CalculationInput): PressureResult {
  const bikeType = input.bike.bikeType
  const axleLoads = calculateAxleLoads(input)
  const ridePriority = resolveRidePriority(input)

  const context: WheelContext = {
    bikeType,
    surface: input.surface,
    ridePriority,
    impactFactor: resolveDisciplineProfile(bikeType).impactFactor,
    estimateRimInflation: resolveEstimateRimInflation(input),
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
    effectiveFrontWidthMm: roundWidthMm(front.effectiveWidthMm),
    effectiveRearWidthMm: roundWidthMm(rear.effectiveWidthMm),
  }
}

/** Static axle loads (kg) and the front share `0..1` used by the result gauge. */
export interface AxleLoadSplit {
  readonly frontKg: number
  readonly rearKg: number
  readonly frontShare: number
}

/**
 * Public view of the axle split the engine calculates with — the same masses
 * (discipline ratio, luggage position, hardtail shift), exposed for display.
 */
export function calculateAxleLoadSplit(input: CalculationInput): AxleLoadSplit {
  const { frontKg, rearKg } = calculateAxleLoads(input)
  const totalKg = frontKg + rearKg
  return { frontKg, rearKg, frontShare: totalKg > 0 ? frontKg / totalKg : 0.5 }
}

/**
 * Gay-Lussac's law for a sealed tire: the gauge pressure `bar` set at `fromC`
 * once the air reaches `toC`, `(P + P_atm) × T_to / T_from − P_atm`, rounded
 * like every other bar figure.
 */
export function pressureAfterTemperatureChange(bar: number, fromC: number, toC: number): number {
  const shifted =
    (bar + ATMOSPHERIC_PRESSURE_BAR) * ((toC + KELVIN_OFFSET) / (fromC + KELVIN_OFFSET)) -
    ATMOSPHERIC_PRESSURE_BAR
  return roundBar(Math.max(0, shifted))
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

  const profile = resolveDisciplineProfile(bikeType)
  const luggageSplit = resolveLuggageSplit(input.luggageDistribution, bikeType)
  // A hardtail has no shock: its rigid rear triangle takes a bigger dynamic load
  // while its steeper geometry moves part of the mass onto the front wheel.
  const isHardtail = isHardtailSetup(input)
  const frontWeightRatio =
    profile.frontWeightRatio + (isHardtail ? HARDTEIL_FRONT_WEIGHT_SHIFT : 0)
  const rearLoadFactor = isHardtail ? HARDTEIL_REAR_LOAD_FACTOR : NEUTRAL_COEFFICIENT

  return {
    frontKg: riderAndBikeKg * frontWeightRatio + luggageKg * luggageSplit.front,
    rearKg:
      (riderAndBikeKg * (1 - frontWeightRatio) + luggageKg * luggageSplit.rear) * rearLoadFactor,
  }
}

/**
 * Whether the setup rides a hardtail.
 *
 * Only the four MTB disciplines have a frame choice, and only an explicit
 * `'hardtail'` receives the rigid-rear correction: a full-suspension frame, a
 * non-MTB bike and a missing value are all the calibrated full-suspension
 * baseline.
 */
function isHardtailSetup(input: CalculationInput): boolean {
  return input.mtbSuspension === 'hardtail' && isMtbDiscipline(input.bike.bikeType)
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
 * Applies the whole torus-volume model to a single wheel.
 *
 * `contactPatchBar` holds the load / air-chamber law (see the module header):
 * the wheel load, the volume-equivalent width of the torus, the bead-seat
 * diameter of the wheel and its width-aware exponent produce the base pressure,
 * and the tube, surface, rim-material, casing, landing-impact and ride-priority
 * modifiers scale it. The frame type itself still only changes the axle loads.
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
  const effectiveWidthMm = calculateEffectiveWidthMm(spec, context.estimateRimInflation)
  const isHookless = spec.rimType === 'hookless'

  const contactPatchBar =
    CONTACT_PATCH_COEFFICIENT_BAR *
    Math.pow(Math.max(0, axleLoadKg), LOAD_EXPONENT) /
    widthVolumeEquivalentMm(effectiveWidthMm)
  const adjustedBar =
    contactPatchBar *
    wheelDiameterFactor(spec.diameter, effectiveWidthMm) *
    tubeTypeCoefficient(spec.tubeType, effectiveWidthMm) *
    surfaceMultiplier(context.surface, effectiveWidthMm) *
    // Landing impact of the jump disciplines; `1` for everything else.
    context.impactFactor *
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
    effectiveWidthMm,
    hooklessLimited: isHookless && finiteBar > HOOKLESS_MAX_PRESSURE_BAR,
    // Only blame the casing capacity when it is the limit that actually binds: a
    // hookless bead that is stricter than the casing keeps its own flag.
    maxWidthCeilingApplied: finiteBar > capacityBar && capacityBar < engineBar,
  }
}

/**
 * Wheel-size (bead-seat diameter) factor of the pressure model.
 *
 * The air volume of a torus grows with the circumference of the wheel, so the
 * same casing width holds less air on a smaller wheel and needs proportionally
 * more pressure: `(622 / BSD) ** β` puts 20" ~16 % above 29"/700c, 16" ~6 % above
 * 20", 26" ~3.5 % above 29" and the oversized 32" wheel ~3.5 % below it — on a
 * narrow casing, where `β = 0.35`. The exponent fades to `0.15` as the air
 * chamber grows (`bsdVolumeExponent`), because a tall wide sidewall absorbs the
 * impacts itself, so a 20" minivelo balloon is not punished like a 20" road tire.
 * 700c and 29" share a 622 mm bead seat and therefore the same factor, as do
 * 650b and 27.5" (584 mm).
 *
 * @example wheelDiameterFactor('20') // 1.156 (narrow casing)
 * @example wheelDiameterFactor('20', 60) // 1.066 (wide casing)
 * @example wheelDiameterFactor('32') // 0.966
 */
export function wheelDiameterFactor(
  diameter: WheelDiameter,
  effectiveWidthMm: number = BSD_EXPONENT_TAPER_START_MM,
): number {
  const beadSeatDiameterMm =
    BEAD_SEAT_DIAMETER_MM[diameter] ?? BEAD_SEAT_DIAMETER_MM['700c']
  return Math.pow(REFERENCE_BSD_MM / beadSeatDiameterMm, bsdVolumeExponent(effectiveWidthMm))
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

/** Discipline ceiling for a wheel size, `null` when the per-width capacity decides. */
function disciplineCeilingBar(bikeType: BikeType, diameter: WheelDiameter): number | null {
  const bounds = DISCIPLINE_PRESSURE_BOUNDS[bikeType]
  if (bounds === undefined) {
    return null
  }
  return bounds.ceilingByDiameterBar?.[diameter] ?? bounds.ceilingBar ?? null
}

/**
 * ETRTO reference inner rim width of a nominal casing width, in mm.
 *
 * The published rim tables grow slower than the casing — 19 mm under a 28 mm
 * tire, 23 mm under 40 mm and 28.6 mm under 60 mm — which is a power law with a
 * 0.536 exponent. Above the floatation hand-off the table leaves the ETRTO
 * road/MTB range and continues linearly to the floatation reference (80 mm under
 * a 114 mm tire, i.e. 4.5" on 80 mm rims). The two branches are blended with a
 * `smoothstep` over 55–70 mm: the blend weight and its derivative are both 0 at
 * 55 and both 1 at 70, so neither the value nor the slope of the reference rim
 * jumps at the hand-off. The result is continuous and strictly increasing, so a
 * wider casing never claims a narrower reference rim.
 *
 * @example referenceRimWidthMm(28) // 19
 * @example referenceRimWidthMm(40) // 23
 * @example referenceRimWidthMm(114) // 80
 */
export function referenceRimWidthMm(nominalWidthMm: number): number {
  const widthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(nominalWidthMm))
  const powerLawMm =
    REFERENCE_RIM_WIDTH_MM *
    Math.pow(widthMm / REFERENCE_RIM_TIRE_WIDTH_MM, REFERENCE_RIM_WIDTH_EXPONENT)
  const exponentBlend = smoothstep(
    (widthMm - REFERENCE_RIM_HANDOFF_START_MM) /
      (REFERENCE_RIM_HANDOFF_END_MM - REFERENCE_RIM_HANDOFF_START_MM),
  )
  if (exponentBlend === 0) {
    return powerLawMm
  }
  // The floatation line is pinned to the two verified fat-bike anchors, so the
  // 114 mm casing keeps its 80 mm reference rim whatever the blend does below.
  const handoffMm =
    REFERENCE_RIM_WIDTH_MM *
    Math.pow(
      FAT_REFERENCE_TIRE_WIDTH_MM / REFERENCE_RIM_TIRE_WIDTH_MM,
      REFERENCE_RIM_WIDTH_EXPONENT,
    )
  const slope =
    (FAT_REFERENCE_RIM_WIDTH_MM - handoffMm) /
    (FAT_TIRE_REFERENCE_WIDTH_MM - FAT_REFERENCE_TIRE_WIDTH_MM)
  const floatationMm = handoffMm + slope * (widthMm - FAT_REFERENCE_TIRE_WIDTH_MM)
  return powerLawMm + (floatationMm - powerLawMm) * exponentBlend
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

/**
 * Tubeless multiplier of an effective air-chamber width.
 *
 * A butyl tube costs the same few per cent on every casing, but the reason to go
 * tubeless is bell-shaped in the air volume: on a narrow road casing the
 * rim-bottoming limit barely moves (`1 − TUBELESS_NARROW_DISCOUNT`), on a 38–48 mm
 * gravel / MTB casing the eliminated pinch flat is what allows the low pressures
 * the charts ask for (`1 − TUBELESS_PEAK_DISCOUNT`), and on a 66 mm+ casing the
 * volume alone already prevents pinch flats, so the advantage shrinks back to
 * `1 − TUBELESS_WIDE_DISCOUNT`. Both transitions are smoothsteps, so no width
 * boundary ever produces a pressure step, and a foam insert takes another
 * `INSERT_PRESSURE_MULTIPLIER` off because it carries part of the load.
 *
 * The falling taper is stretched over 48 → 66 mm rather than 48 → 60 mm so its
 * pressure rise can never outrun the torus volume growth `G(W_eff)`: a wider
 * tubeless casing stays strictly softer than a narrower one (see
 * `TUBELESS_WIDE_END_MM`).
 *
 * @example tubeTypeCoefficient('tubes', 40) // 1
 * @example tubeTypeCoefficient('tubeless', 28) // 0.98
 * @example tubeTypeCoefficient('tubeless', 43) // 0.84
 * @example tubeTypeCoefficient('tubeless', 61) // 0.91
 * @example tubeTypeCoefficient('tubeless_insert', 45) // 0.756
 */
function tubeTypeCoefficient(tubeType: TubeType, effectiveWidthMm: number): number {
  if (tubeType === 'tubes') {
    return 1
  }
  if (tubeType === 'tubular') {
    return TUBULAR_COEFFICIENT
  }
  const base = guardedTubelessCoefficient(effectiveWidthMm)
  return tubeType === 'tubeless_insert' ? base * INSERT_PRESSURE_MULTIPLIER : base
}

/**
 * Tubeless discount of an air-chamber width: the bell of `tubeTypeCoefficient`.
 *
 * @example tubelessDiscount(28) // 0.02
 * @example tubelessDiscount(43) // 0.16
 * @example tubelessDiscount(61) // 0.09
 */
function tubelessDiscount(effectiveWidthMm: number): number {
  if (effectiveWidthMm <= TUBELESS_PEAK_START_MM) {
    const rise = smoothstep(
      (effectiveWidthMm - TUBELESS_NARROW_END_MM) /
        (TUBELESS_PEAK_START_MM - TUBELESS_NARROW_END_MM),
    )
    return TUBELESS_NARROW_DISCOUNT + (TUBELESS_PEAK_DISCOUNT - TUBELESS_NARROW_DISCOUNT) * rise
  }
  const fall = smoothstep(
    (effectiveWidthMm - TUBELESS_PEAK_END_MM) /
      (TUBELESS_WIDE_END_MM - TUBELESS_PEAK_END_MM),
  )
  return TUBELESS_PEAK_DISCOUNT + (TUBELESS_WIDE_DISCOUNT - TUBELESS_PEAK_DISCOUNT) * fall
}

/**
 * Monotonicity guardrail of the tubeless bell (`v2.1 Step 17`).
 *
 * The pressure divides by the torus volume `widthVolumeEquivalentMm` *and*
 * multiplies by `1 − tubelessDiscount`, and the two curves do not decelerate at
 * the same width: `WIDTH_VOLUME_ANCHORS` has a calibrated plateau over ~57–63 mm
 * where a wider casing adds almost no air, while the discount is still falling
 * there. Even the stretched 48 → 66 mm taper therefore lifts
 * `(1 − discount(W)) / G(W)` by a fraction of a per cent across that plateau and
 * would ask a wider tubeless casing for *more* pressure.
 *
 * Both curves are smooth between `TUBELESS_GUARDRAIL_WIDTHS_MM`, so the running
 * minimum of `(1 − discount(w)) × G(W) / G(w)` over those breakpoints is the
 * exact cap that keeps a wider casing strictly softer. It binds only inside a
 * volume plateau; everywhere else the bell itself already decreases.
 *
 * @example guardedTubelessCoefficient(43) // 0.84 (bell peak, no clamp)
 * @example guardedTubelessCoefficient(62) // ~0.887 (57.1 mm plateau cap)
 */
function guardedTubelessCoefficient(effectiveWidthMm: number): number {
  const volumeWidth = widthVolumeEquivalentMm(effectiveWidthMm)
  let coefficient = 1 - tubelessDiscount(effectiveWidthMm)

  for (const widthMm of TUBELESS_GUARDRAIL_WIDTHS_MM) {
    if (widthMm >= effectiveWidthMm) {
      break
    }
    const candidate =
      ((1 - tubelessDiscount(widthMm)) * volumeWidth) / widthVolumeEquivalentMm(widthMm)
    coefficient = Math.min(coefficient, candidate)
  }

  return coefficient
}

/**
 * Effective air-chamber width of a wheel: the casing width expanded by its rim.
 *
 * `W_eff = W_nom + 0.42 × (W_rim − W_ref(W_nom))` converts the rim offset into
 * equivalent air volume: a rim wider than the ETRTO reference of the casing
 * makes it rounder and wider (softer), a narrower rim pinches it (firmer). The
 * correction is clamped to ±25 % of the nominal width, so an extreme rim
 * combination cannot invert or explode the pressure, and a wheel without a
 * stored rim width keeps its nominal width (legacy wheels keep calculating).
 *
 * `estimateRimInflation: false` is the caliper-measured mode: the rider entered
 * the width of the casing as it actually sits on the rim, so the rim term is
 * skipped entirely and `W_eff = W_nom` whatever the rim width.
 *
 * @example calculateEffectiveWidthMm(spec(28, 21), true) // 28.84
 * @example calculateEffectiveWidthMm(spec(114, 80), true) // 114
 * @example calculateEffectiveWidthMm(spec(43, 30), false) // 43
 */
function calculateEffectiveWidthMm(spec: WheelSpec, estimateRimInflation: boolean): number {
  const tireWidthMm = Math.max(MIN_TIRE_WIDTH_MM, toFiniteNumber(spec.tireWidthMm))
  if (!estimateRimInflation) {
    return tireWidthMm
  }

  const rimInnerWidthMm = toFiniteNumber(spec.rimInnerWidthMm)
  if (rimInnerWidthMm <= 0) {
    return tireWidthMm
  }

  const limitMm = tireWidthMm * RIM_WIDTH_EXPANSION_LIMIT_SHARE
  const rawDeltaMm = RIM_WIDTH_EXPANSION_SHARE * (rimInnerWidthMm - referenceRimWidthMm(tireWidthMm))
  const expandedMm = tireWidthMm + clamp(rawDeltaMm, -limitMm, limitMm)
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
 * Whether the rim-induced ballooning applies (default `true`).
 *
 * Only an explicit `false` switches the engine to the caliper-measured mode
 * (`W_eff = W_nom`). A missing value and every legacy caller keep the estimate,
 * so old presets and the shared physics model stay unchanged.
 */
function resolveEstimateRimInflation(input: CalculationInput): boolean {
  return input.estimateRimInflation !== false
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

/** Effective widths are reported to `0.1` mm, matching the caption in the UI. */
function roundWidthMm(widthMm: number): number {
  return Math.round(widthMm * 10) / 10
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
