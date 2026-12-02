import { effectiveMaximumPressureBar } from '@/core/calculator'
import {
  BIKE_TYPE_EMOJI,
  BIKE_TYPE_LABELS,
  LUGGAGE_DISTRIBUTION_OPTIONS,
  MTB_SUSPENSION_LABELS,
  RIM_MATERIAL_OPTIONS,
  SURFACE_TYPE_OPTIONS,
  TUBE_TYPE_OPTIONS,
  getDefaultLuggageDistribution,
  isMtbDiscipline,
  normalizeLuggageDistribution,
  resolveMtbSuspension,
} from '@/core/defaults'
import { resolveProSettings } from '@/core/inputState'
import type {
  BikeType,
  CalculationInput,
  LuggageDistribution,
  MtbSuspension,
  PressureResult,
  RidePriority,
  RimMaterial,
  SurfaceType,
  TubeType,
  WheelSpec,
} from '@/types/calculator'

/**
 * Shareable text summary of a calculation.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no clipboard, no
 * Telegram SDK — it only turns `CalculationInput` + `PressureResult` into a
 * Russian string, so it is deterministic and unit-testable. The UI
 * (`@/components/ResultDisplay`) copies the returned text through
 * `@/telegram/webApp`.
 */

/**
 * Signature closing every shared calculation.
 *
 * It is the exact, unstyled line `"Посчитано в @BikeTPCbot"` — no emoji, no
 * trailing punctuation and, deliberately, no `https://` / `t.me/` prefix: the
 * bare `@mention` stays clickable in Telegram without triggering a link-preview
 * card. So the digest always states where the numbers come from and the line is
 * easy to assert on.
 */
export const CALCULATION_SIGNATURE = 'Посчитано в @BikeTPCbot'

/** Emoji used when a stored preset carries an unknown discipline. */
const FALLBACK_BIKE_EMOJI = '🚴'

/** Russian labels come from the single source of truth in `@/core/defaults`. */
const SURFACE_TYPE_LABELS: ReadonlyMap<SurfaceType, string> = new Map(
  SURFACE_TYPE_OPTIONS.map((option) => [option.value, option.label]),
)

const TUBE_TYPE_LABELS: ReadonlyMap<TubeType, string> = new Map(
  TUBE_TYPE_OPTIONS.map((option) => [option.value, option.label]),
)

const RIM_MATERIAL_LABELS: ReadonlyMap<RimMaterial, string> = new Map(
  RIM_MATERIAL_OPTIONS.map((option) => [option.value, option.label]),
)

const LUGGAGE_DISTRIBUTION_LABELS_MAP: ReadonlyMap<LuggageDistribution, string> = new Map(
  LUGGAGE_DISTRIBUTION_OPTIONS.map((option) => [option.value, option.label]),
)

/**
 * Builds the chat-ready setup summary.
 *
 * Layout: header with the discipline emoji, weights, tire setup, the MTB frame
 * type (when the discipline has one), the pressure itself and then the optional
 * Pro-mode notes (luggage position, temperature compensation, the ride priority,
 * carbon rims, ETRTO hookless limit, per-width pressure ceiling) — one fact per
 * line, so it survives narrow Telegram bubbles.
 * The block always ends with `CALCULATION_SIGNATURE`.
 *
 * @param input The setup that produced `result` (same one shown in the form).
 * @param result Output of `calculateTirePressure`.
 */
export function formatCalculationSummary(
  input: CalculationInput,
  result: PressureResult,
): string {
  const bikeType = input.bike.bikeType
  const proSettings = resolveProSettings(input)

  const lines: string[] = [
    `${emojiFor(bikeType)} Расчёт давления: ${bikeTypeLabel(bikeType)} (${labelOrValue(SURFACE_TYPE_LABELS, input.surface)})`,
    buildWeightLine(input),
    buildTireLine(input.bike.frontWheel, input.bike.rearWheel),
  ]

  const suspensionLine = buildMtbSuspensionLine(bikeType, input.mtbSuspension)
  if (suspensionLine !== null) {
    lines.push(suspensionLine)
  }

  lines.push(buildPressureLine(result))

  const luggageLine = buildLuggageLine(input, proSettings.isProMode)
  if (luggageLine !== null) {
    lines.push(luggageLine)
  }

  if (result.hasSignificantTempDiff === true) {
    const temperatureLine = buildTemperatureLine(
      result,
      proSettings.inflationTempC,
      proSettings.ridingTempC,
    )
    if (temperatureLine !== null) {
      lines.push(temperatureLine)
    }
  }

  const priorityLine = buildRidePriorityLine(proSettings.ridePriority, result)
  if (priorityLine !== null) {
    lines.push(priorityLine)
  }

  const rimMaterialLine = buildRimMaterialLine(input.bike.frontWheel, input.bike.rearWheel)
  if (rimMaterialLine !== null) {
    lines.push(rimMaterialLine)
  }

  if (result.frontHooklessLimited === true || result.rearHooklessLimited === true) {
    lines.push('⚠️ Учтён лимит ETRTO Hookless (макс. 5.0 bar)')
  }

  const widthCeilingLine = buildWidthCeilingLine(input, result)
  if (widthCeilingLine !== null) {
    lines.push(widthCeilingLine)
  }

  lines.push(CALCULATION_SIGNATURE)

  return lines.join('\n')
}

/**
 * Note of the casing capacity clamp.
 *
 * A casing that wide cannot hold more air safely, so the engine capped the
 * pressure at `effectiveMaximumPressureBar()` — the discipline window of the
 * bike (BMX, cargo, folding) or its per-width capacity. The line reports the
 * tightest limit that applied and stays silent unless the clamp triggered.
 */
function buildWidthCeilingLine(input: CalculationInput, result: PressureResult): string | null {
  const ceilings: number[] = []
  if (result.frontMaxWidthCeilingApplied === true) {
    ceilings.push(effectiveMaximumPressureBar(input.bike.bikeType, input.bike.frontWheel))
  }
  if (result.rearMaxWidthCeilingApplied === true) {
    ceilings.push(effectiveMaximumPressureBar(input.bike.bikeType, input.bike.rearWheel))
  }
  if (ceilings.length === 0) {
    return null
  }

  return `⚠️ Предел для ширины покрышки: макс. ${formatBar(Math.min(...ceilings))} bar`
}

/**
 * Ride priority note of the three-position Pro toggle.
 *
 * `'balance'` is the neutral calibrated baseline, so it stays silent: the digest
 * only mentions the priority when the numbers actually deviate from it (and
 * Basic mode, which `resolveProSettings` pins to `'balance'`, never shows it).
 */
function buildRidePriorityLine(
  ridePriority: RidePriority,
  result: PressureResult,
): string | null {
  if (ridePriority === 'comfort') {
    return `🛋️ Приоритет: Комфорт (−7% давления, ~+${result.comfortWattDelta ?? 0} Вт)`
  }
  if (ridePriority === 'speed') {
    return '⚡ Приоритет: Скорость (+7% давления)'
  }
  return null
}

/** Carbon rims are stiffer, so they run ~3.5 % less pressure than alloy ones. */
function buildRimMaterialLine(frontWheel: WheelSpec, rearWheel: WheelSpec): string | null {
  const frontIsCarbon = frontWheel.rimMaterial === 'carbon'
  const rearIsCarbon = rearWheel.rimMaterial === 'carbon'
  if (!frontIsCarbon && !rearIsCarbon) {
    return null
  }

  const carbonLabel = labelOrValue(RIM_MATERIAL_LABELS, 'carbon')
  const alloyLabel = labelOrValue(RIM_MATERIAL_LABELS, 'alloy')
  const materialLabel = frontIsCarbon && rearIsCarbon ? carbonLabel : `${alloyLabel} / ${carbonLabel}`

  return `🪶 Обода: ${materialLabel} (−3.5% давления)`
}

/**
 * Frame type of an MTB setup (`Хардтейл` / `Двухподвес`).
 *
 * Only the four MTB disciplines have a frame choice, so the line stays silent for
 * every other bike. A hardtail is worth calling out: its rigid rear triangle is
 * exactly what raises the rear pressure.
 */
function buildMtbSuspensionLine(
  bikeType: BikeType,
  mtbSuspension: MtbSuspension | undefined,
): string | null {
  if (!isMtbDiscipline(bikeType)) {
    return null
  }

  const suspension = resolveMtbSuspension(bikeType, mtbSuspension)
  if (suspension === null) {
    return null
  }

  const label = MTB_SUSPENSION_LABELS[suspension]
  return suspension === 'hardtail'
    ? `🔧 Рама: ${label} (+6% к заднему колесу)`
    : `🔧 Рама: ${label}`
}

/**
 * `🧳 Груз: Задний багажник / баулы` — Pro mode only, and only once the setup
 * actually carries luggage (the position changes the axle split, so it belongs
 * in the shared text next to the weights).
 */
function buildLuggageLine(input: CalculationInput, isProMode: boolean): string | null {
  if (!isProMode || !(input.gearWeightKg > 0)) {
    return null
  }

  const distribution =
    normalizeLuggageDistribution(input.luggageDistribution) ??
    getDefaultLuggageDistribution(input.bike.bikeType)
  return `🧳 Груз: ${labelOrValue(LUGGAGE_DISTRIBUTION_LABELS_MAP, distribution)}`
}

/** `⚖️ Вес: 75 кг + 9 кг вел (+ 4 кг груз)` — luggage only when it is used. */
function buildWeightLine(input: CalculationInput): string {
  let line = `⚖️ Вес: ${formatNumber(input.riderWeightKg)} кг + ${formatNumber(input.bike.bikeWeightKg)} кг вел`

  if (input.gearWeightKg > 0) {
    line += ` + ${formatNumber(input.gearWeightKg)} кг груз`
  }

  return line
}

/**
 * One line when both wheels share width and mounting (Basic mode or genuinely
 * identical wheels), two when Pro mode set them up differently.
 */
function buildTireLine(frontWheel: WheelSpec, rearWheel: WheelSpec): string {
  const frontTubeLabel = labelOrValue(TUBE_TYPE_LABELS, frontWheel.tubeType)
  const rearTubeLabel = labelOrValue(TUBE_TYPE_LABELS, rearWheel.tubeType)
  const isSameSetup =
    frontWheel.tireWidthMm === rearWheel.tireWidthMm && frontWheel.tubeType === rearWheel.tubeType

  if (isSameSetup) {
    return `🛞 Покрышки: ${formatNumber(frontWheel.tireWidthMm)} мм (${frontTubeLabel})`
  }

  return `🛞 Перед: ${formatNumber(frontWheel.tireWidthMm)} мм (${frontTubeLabel}) · Зад: ${formatNumber(rearWheel.tireWidthMm)} мм (${rearTubeLabel})`
}

/** `🎯 Давление: Перед 4.7 bar (68 psi) · Зад 5.1 bar (74 psi)` */
function buildPressureLine(result: PressureResult): string {
  return (
    `🎯 Давление: Перед ${formatBar(result.front.bar)} bar (${Math.round(result.front.psi)} psi)` +
    ` · Зад ${formatBar(result.rear.bar)} bar (${Math.round(result.rear.psi)} psi)`
  )
}

/** Charles's Law advice — the gauge pressure to set indoors for a cold ride. */
function buildTemperatureLine(
  result: PressureResult,
  inflationTempC: number,
  ridingTempC: number,
): string | null {
  if (result.frontInflationBar === undefined || result.rearInflationBar === undefined) {
    return null
  }

  return (
    `🌡 Накачка при ${formatSignedNumber(inflationTempC)}°C: ` +
    `Перед ${formatBar(result.frontInflationBar)} bar · Зад ${formatBar(result.rearInflationBar)} bar ` +
    `(для ${formatSignedNumber(ridingTempC)}°C)`
  )
}

function emojiFor(bikeType: BikeType): string {
  return BIKE_TYPE_EMOJI[bikeType] || FALLBACK_BIKE_EMOJI
}

/** Discipline label; an unknown runtime value (corrupt preset) stays raw. */
function bikeTypeLabel(bikeType: BikeType): string {
  return Object.hasOwn(BIKE_TYPE_LABELS, bikeType) ? BIKE_TYPE_LABELS[bikeType] : bikeType
}

/** Unknown runtime values (corrupt presets) fall back to the raw value. */
function labelOrValue<TValue extends string>(
  labels: ReadonlyMap<TValue, string>,
  value: TValue,
): string {
  return labels.get(value) ?? value
}

/** Integers stay compact (`75`), fractions keep one decimal (`75.5`). */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return '0'
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

/** Floatation pressures keep 2 decimals, everything else 1 (as in `ResultDisplay`). */
function formatBar(bar: number): string {
  return Math.abs(bar) < 1 ? bar.toFixed(2) : bar.toFixed(1)
}

/** `+20` / `-10`: the sign makes a temperature difference read at a glance. */
function formatSignedNumber(value: number): string {
  return `${value > 0 ? '+' : ''}${formatNumber(value)}`
}
