import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  calculateTirePressure,
  effectiveMaximumPressureBar,
  minimumPressureBar,
} from '@/core/calculator'
import {
  MTB_FATBIKE_TOLERANCE_BAR,
  REFERENCE_CASES,
  ROAD_GRAVEL_TOLERANCE_BAR,
  SMALL_WHEEL_TOLERANCE_BAR,
  toCalculationInput,
} from '@/core/referenceDataset'
import type { ReferenceBenchmarkCase } from '@/core/referenceDataset'
import type { BikeType } from '@/types/calculator'

/**
 * Calibration benchmark of the engine against the verified industry reference
 * dataset (v2.0 Step 2).
 *
 * The suite runs the v2.0 torus-volume engine on all 14 published cases (SILCA,
 * SRAM AXS, Wolf Tooth, Frank Berto plus the BMX / cargo class ratings), prints
 * a comparison table plus the overall Mean Absolute Error, and enforces the
 * calibration contract of Step 2:
 *
 *   - every case must land inside its own `toleranceBar` window on both wheels
 *     (0.15 bar road/gravel, 0.10 bar MTB/fatbike, 0.20 bar BMX/cargo),
 *   - the overall MAE must stay below `MAX_MEAN_ABSOLUTE_ERROR_BAR`,
 *   - and every pressure still has to be physically sound: finite, positive, the
 *     rear never softer than the front, both inside
 *     `[minimumPressureBar, effectiveMaximumPressureBar]`.
 */

/** Rounding slack of the engine's bar values (1e-9 bar is far below 0.01 bar). */
const PRESSURE_EPSILON_BAR = 1e-9

/**
 * Slack of the tolerance comparison.
 *
 * Both the chart value and the engine value are one-decimal numbers, so a delta
 * that is exactly ±`toleranceBar` in decimal can evaluate to
 * `0.10000000000000009` in binary floating point; that difference is the
 * representation, not a calibration error.
 */
const TOLERANCE_EPSILON_BAR = 1e-9

/**
 * Accuracy ceiling of the whole calibration, in bar.
 *
 * The 14 published charts disagree with each other by a few hundredths of a bar
 * on the same casing, so a well-calibrated engine converges on ~0.02–0.04 bar;
 * 0.05 bar is the contract this suite enforces, which leaves room for a single
 * re-calibration without hiding a regression.
 */
const MAX_MEAN_ABSOLUTE_ERROR_BAR = 0.05

/** Fixed widths of the diagnostic table, in characters. */
const CASE_ID_COLUMN_WIDTH = 18
const PRESSURE_COLUMN_WIDTH = 12
const DELTA_COLUMN_WIDTH = 14

/** Disciplines the narrower `MTB_FATBIKE_TOLERANCE_BAR` window applies to. */
const MTB_AND_FAT_BIKE_TYPES: readonly BikeType[] = [
  'mtb_xc',
  'mtb_trail',
  'mtb_enduro',
  'mtb_dh',
  'fat',
]

/** One benchmark case after the engine ran on it. */
interface BenchmarkRow {
  readonly benchmarkCase: ReferenceBenchmarkCase
  readonly actualFrontBar: number
  readonly actualRearBar: number
  readonly frontDeltaBar: number
  readonly rearDeltaBar: number
  readonly withinTolerance: boolean
}

/** The whole run: per-case rows plus the aggregate accuracy metrics. */
interface BenchmarkReport {
  readonly rows: readonly BenchmarkRow[]
  readonly meanAbsoluteErrorBar: number
  readonly frontMeanAbsoluteErrorBar: number
  readonly rearMeanAbsoluteErrorBar: number
  readonly withinToleranceCount: number
}

const REPORT = buildBenchmarkReport()

describe('v2.0 industry reference benchmark', () => {
  test('prints the calibrated comparison table and the overall MAE', () => {
    console.log(formatReport(REPORT))

    assert.equal(REPORT.rows.length, REFERENCE_CASES.length)
    assert.ok(Number.isFinite(REPORT.meanAbsoluteErrorBar), 'MAE must be a finite number')
    assert.ok(
      REPORT.meanAbsoluteErrorBar < MAX_MEAN_ABSOLUTE_ERROR_BAR,
      `overall MAE ${REPORT.meanAbsoluteErrorBar.toFixed(3)} bar must stay below ` +
        `${MAX_MEAN_ABSOLUTE_ERROR_BAR} bar`,
    )
    assert.equal(
      REPORT.withinToleranceCount,
      REPORT.rows.length,
      'every reference case must land inside its tolerance window',
    )
  })

  test('reference dataset holds 14 unique, self-consistent cases', () => {
    assert.equal(REFERENCE_CASES.length, 14)

    const ids = new Set(REFERENCE_CASES.map((benchmarkCase) => benchmarkCase.id))
    assert.equal(ids.size, REFERENCE_CASES.length, 'case ids must be unique')

    for (const benchmarkCase of REFERENCE_CASES) {
      const { id } = benchmarkCase
      assert.ok(benchmarkCase.description.length > 0, `${id}: description is required`)
      assert.ok(benchmarkCase.expectedFrontBar > 0, `${id}: expected front pressure must be positive`)
      assert.ok(
        benchmarkCase.expectedRearBar >= benchmarkCase.expectedFrontBar,
        `${id}: the rear chart value is never below the front one`,
      )
      assert.ok(
        benchmarkCase.toleranceBar > 0 && benchmarkCase.toleranceBar <= SMALL_WHEEL_TOLERANCE_BAR,
        `${id}: tolerance must be inside (0, ${SMALL_WHEEL_TOLERANCE_BAR}] bar`,
      )
      if (MTB_AND_FAT_BIKE_TYPES.includes(benchmarkCase.bikeType)) {
        assert.equal(
          benchmarkCase.toleranceBar,
          MTB_FATBIKE_TOLERANCE_BAR,
          `${id}: MTB / floatation cases use the ${MTB_FATBIKE_TOLERANCE_BAR} bar window`,
        )
      }
      assert.ok(benchmarkCase.systemWeightKg > 0, `${id}: system weight must be positive`)
      assert.ok(
        benchmarkCase.gearWeightKg >= 0 && benchmarkCase.gearWeightKg < benchmarkCase.systemWeightKg,
        `${id}: cargo is a part of the quoted system weight`,
      )
      assert.ok(benchmarkCase.wheel.tireWidthMm > 0, `${id}: tire width must be positive`)
      assert.ok(benchmarkCase.wheel.rimInnerWidthMm > 0, `${id}: rim width must be positive`)
    }
  })

  for (const row of REPORT.rows) {
    test(`${row.benchmarkCase.id}: within the chart tolerance and physically sound`, () => {
      const { benchmarkCase } = row
      const input = toCalculationInput(benchmarkCase)
      const minBar = minimumPressureBar(benchmarkCase.wheel.tireWidthMm, benchmarkCase.bikeType)
      const maxBar = effectiveMaximumPressureBar(benchmarkCase.bikeType, input.bike.frontWheel)

      // The calibration contract: both wheels inside the per-case tolerance.
      assert.ok(
        isWithinTolerance(row.frontDeltaBar, benchmarkCase.toleranceBar),
        `${benchmarkCase.id}: front ${row.actualFrontBar} bar is ${formatDelta(row.frontDeltaBar)} ` +
          `from the published ${benchmarkCase.expectedFrontBar} bar ` +
          `(tolerance ±${benchmarkCase.toleranceBar} bar)`,
      )
      assert.ok(
        isWithinTolerance(row.rearDeltaBar, benchmarkCase.toleranceBar),
        `${benchmarkCase.id}: rear ${row.actualRearBar} bar is ${formatDelta(row.rearDeltaBar)} ` +
          `from the published ${benchmarkCase.expectedRearBar} bar ` +
          `(tolerance ±${benchmarkCase.toleranceBar} bar)`,
      )

      assert.ok(Number.isFinite(row.actualFrontBar), `${benchmarkCase.id}: front pressure is finite`)
      assert.ok(Number.isFinite(row.actualRearBar), `${benchmarkCase.id}: rear pressure is finite`)
      assert.ok(row.actualFrontBar > 0, `${benchmarkCase.id}: front pressure is positive`)
      assert.ok(row.actualRearBar > 0, `${benchmarkCase.id}: rear pressure is positive`)
      assert.ok(
        row.actualFrontBar >= minBar - PRESSURE_EPSILON_BAR &&
          row.actualFrontBar <= maxBar + PRESSURE_EPSILON_BAR,
        `${benchmarkCase.id}: front ${row.actualFrontBar} bar outside [${minBar}, ${maxBar}]`,
      )
      assert.ok(
        row.actualRearBar >= minBar - PRESSURE_EPSILON_BAR &&
          row.actualRearBar <= maxBar + PRESSURE_EPSILON_BAR,
        `${benchmarkCase.id}: rear ${row.actualRearBar} bar outside [${minBar}, ${maxBar}]`,
      )
      assert.ok(
        row.actualRearBar >= row.actualFrontBar,
        `${benchmarkCase.id}: the rear casing is never softer than the front one`,
      )
    })
  }
})

/** Runs the engine on every reference case and aggregates the accuracy metrics. */
function buildBenchmarkReport(): BenchmarkReport {
  const rows = REFERENCE_CASES.map(buildRow)
  const caseCount = rows.length
  const sumAbsoluteError = (pick: (row: BenchmarkRow) => number): number =>
    rows.reduce((sum, row) => sum + Math.abs(pick(row)), 0)

  return {
    rows,
    meanAbsoluteErrorBar: sumAbsoluteError((row) => row.frontDeltaBar + row.rearDeltaBar) / (caseCount * 2),
    frontMeanAbsoluteErrorBar: sumAbsoluteError((row) => row.frontDeltaBar) / caseCount,
    rearMeanAbsoluteErrorBar: sumAbsoluteError((row) => row.rearDeltaBar) / caseCount,
    withinToleranceCount: rows.filter((row) => row.withinTolerance).length,
  }
}

/** How far a case may deviate, allowing for the binary representation of a delta. */
function isWithinTolerance(deltaBar: number, toleranceBar: number): boolean {
  return Math.abs(deltaBar) <= toleranceBar + TOLERANCE_EPSILON_BAR
}

/** Calculates one case and measures it against the published pressures. */
function buildRow(benchmarkCase: ReferenceBenchmarkCase): BenchmarkRow {
  const result = calculateTirePressure(toCalculationInput(benchmarkCase))
  const frontDeltaBar = result.front.bar - benchmarkCase.expectedFrontBar
  const rearDeltaBar = result.rear.bar - benchmarkCase.expectedRearBar

  return {
    benchmarkCase,
    actualFrontBar: result.front.bar,
    actualRearBar: result.rear.bar,
    frontDeltaBar,
    rearDeltaBar,
    withinTolerance:
      isWithinTolerance(frontDeltaBar, benchmarkCase.toleranceBar) &&
      isWithinTolerance(rearDeltaBar, benchmarkCase.toleranceBar),
  }
}

/** Renders the diagnostic table and the MAE summary printed by the suite. */
function formatReport(report: BenchmarkReport): string {
  const header = formatTableRow('Case ID', 'Expected F/R', 'Actual F/R', 'Delta F/R')
  // The rule keeps the header's column boundaries, so the grid stays aligned.
  const separator = header.replace(/[^|]/g, '-')

  const lines = [
    'v2.1 Step 16 — industry reference benchmark (torus-volume contact-patch engine)',
    `Cases: ${report.rows.length} | tolerance: ${ROAD_GRAVEL_TOLERANCE_BAR.toFixed(2)} bar road/gravel, ` +
      `${MTB_FATBIKE_TOLERANCE_BAR.toFixed(2)} bar MTB/fatbike, ` +
      `${SMALL_WHEEL_TOLERANCE_BAR.toFixed(2)} bar BMX/cargo, ` +
      `MAE ceiling ${MAX_MEAN_ABSOLUTE_ERROR_BAR.toFixed(2)} bar`,
    header,
    separator,
    ...report.rows.map((row) =>
      formatTableRow(
        row.benchmarkCase.id,
        formatPressurePair(row.benchmarkCase.expectedFrontBar, row.benchmarkCase.expectedRearBar),
        formatPressurePair(row.actualFrontBar, row.actualRearBar),
        `${formatDelta(row.frontDeltaBar)} / ${formatDelta(row.rearDeltaBar)}`,
      ),
    ),
    '',
    `Overall MAE: ${report.meanAbsoluteErrorBar.toFixed(3)} bar ` +
      `(front ${report.frontMeanAbsoluteErrorBar.toFixed(3)} / rear ${report.rearMeanAbsoluteErrorBar.toFixed(3)}) ` +
      `| within tolerance: ${report.withinToleranceCount}/${report.rows.length}`,
  ]

  return lines.join('\n')
}

/** `4.70 / 5.00` — both wheels of one case, two decimals. */
function formatPressurePair(frontBar: number, rearBar: number): string {
  return `${frontBar.toFixed(2)} / ${rearBar.toFixed(2)}`
}

/** `+0.12` / `-0.50` — an explicitly signed delta in bar. */
function formatDelta(deltaBar: number): string {
  return `${deltaBar < 0 ? '-' : '+'}${Math.abs(deltaBar).toFixed(2)}`
}

/** One `Case ID | Expected F/R | Actual F/R | Delta F/R` table row. */
function formatTableRow(id: string, expected: string, actual: string, delta: string): string {
  return (
    `${id.padEnd(CASE_ID_COLUMN_WIDTH)} | ` +
    `${expected.padStart(PRESSURE_COLUMN_WIDTH)} | ` +
    `${actual.padStart(PRESSURE_COLUMN_WIDTH)} | ` +
    `${delta.padStart(DELTA_COLUMN_WIDTH)}`
  )
}
