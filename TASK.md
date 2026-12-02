## v2.0 Step 1: Industry Reference Dataset & Calibration Benchmark

### Goal
Create a standalone, pure-TypeScript reference dataset using verified industry benchmark values (SILCA, SRAM AXS, Wolf Tooth, Frank Berto) and a calibration test suite to measure baseline accuracy of the current v1.0 engine before implementing the v2.0 torus-volume physics core.

### Requirements
1. **Create `src/core/referenceDataset.ts`**:
   - Pure TypeScript (zero React, DOM, or Telegram SDK imports). Use `@/*` imports only.
   - Export interface `ReferenceBenchmarkCase` with id, description, source, input parameters matching `CalculationInput` (or mapped cleanly to it), `expectedFrontBar`, `expectedRearBar`, and `toleranceBar` (default `0.15` bar for road/gravel, `0.10` bar for MTB/fatbike).
   - Hardcode these exact 12 verified industry reference cases in `REFERENCE_CASES`:
     1. `road_race_75`: 75 kg total, 28mm tubeless, 21mm inner rim, 700C, smooth pavement -> Front `4.70`, Rear `5.00` bar
     2. `road_light_55`: 55 kg total, 28mm tubeless, 21mm inner rim, 700C, smooth pavement -> Front `3.70`, Rear `4.00` bar
     3. `road_endurance_85`: 85 kg total, 32mm tubeless, 23mm inner rim, 700C, rough/worn pavement -> Front `4.10`, Rear `4.40` bar
     4. `road_tubed_90`: 90 kg total, 28mm butyl tubed, 19mm inner rim, 700C, smooth pavement -> Front `5.30`, Rear `5.70` bar
     5. `gravel_race_80`: 80 kg total, 40mm tubeless, 24mm inner rim, 700C, hardpack gravel -> Front `2.30`, Rear `2.50` bar
     6. `gravel_rough_85`: 85 kg total, 45mm tubeless, 25mm inner rim, 700C, loose/rough gravel -> Front `1.90`, Rear `2.10` bar
     7. `bikepack_105`: 105 kg total (with rear/frame cargo load), 45mm tubeless, 25mm inner rim, 700C, gravel -> Front `2.30`, Rear `2.70` bar
     8. `xc_hardtail_78`: 78 kg total, 57mm (2.25") tubeless, 28mm inner rim, 29", dry trail/roots -> Front `1.35`, Rear `1.50` bar
     9. `trail_full_88`: 88 kg total, 61mm (2.4") tubeless, 30mm inner rim, 29", rocky/roots trail -> Front `1.40`, Rear `1.60` bar
     10. `enduro_insert_92`: 92 kg total, 63mm (2.5") tubeless with tire inserts, 30mm inner rim, 29", rough trail -> Front `1.30`, Rear `1.50` bar
     11. `fatbike_snow_90`: 90 kg total, 114mm (4.5") tubeless, 80mm inner rim, 26", soft snow/sand -> Front `0.42`, Rear `0.48` bar
     12. `city_commute_95`: 95 kg total, 38mm butyl tubed, 19mm inner rim, 700C, mixed city pavement -> Front `3.30`, Rear `3.80` bar
2. **Create `src/core/__tests__/referenceBenchmark.test.ts`**:
   - Use Node's native `node:test` and `node:assert/strict`.
   - Map each `ReferenceBenchmarkCase` to `calculateTirePressure` using `@/core/calculator` and `@/core/defaults`.
   - Print a concise diagnostic table to stdout (`Case ID | Expected F/R | Actual F/R | Delta F/R`) and overall Mean Absolute Error (MAE) in bar.
   - Keep `npm test` green by asserting structural invariants (positive finite pressures, rear >= front, within physical min/max bounds) while logging exact MAE so we can tighten assertions to strict tolerance thresholds in Step 2.
3. **Strict Compliance**:
   - Follow `.clinerules` strictly (`@/*` path aliases, strict TypeScript without `any`).
