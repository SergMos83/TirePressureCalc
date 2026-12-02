## v2.0 Step 3: MTB Suspension Type (Hardtail vs Full-Suspension) & Log Archiving

### Goal
Add MTB suspension selection (`hardtail` vs `full_suspension`) to the v2.0 physics engine, Pro-mode UI, storage persistence, and chat share summary, while archiving verbose v1.0 logs to reduce token overhead.

### Requirements
1. **Archive `AGENT_LOG.md` & Update `.clinerules`**:
   - Move detailed v1.0 entries (Steps 1–12) from `AGENT_LOG.md` into `docs/AGENT_LOG_v1.md`.
   - Keep `AGENT_LOG.md` concise: a 5-line summary of v1.0 + v2.0 Step 1, Step 2, and Step 3 entries.
   - Add a rule in `.clinerules` instructing future tasks to keep `AGENT_LOG.md` entries concise (max 4 lines per step).
2. **Core Physics & Types (`src/core/`)**:
   - Add optional field `mtbSuspension?: 'hardtail' | 'full_suspension'` to `CalculationInput` (with discipline-aware defaults in `src/core/defaults.ts`: `'hardtail'` for `mtb_xc`, `'full_suspension'` for `mtb_trail`, `mtb_enduro`, and `mtb_dh`).
   - Apply physical adjustment in `src/core/calculator.ts` **only** when `bikeType` is an MTB discipline (`mtb_xc`, `mtb_trail`, `mtb_enduro`, `mtb_dh`):
     - When `mtbSuspension === 'hardtail'` on a trail/enduro/DH profile (or compared to full-suspension baseline), increase rear wheel dynamic impact load by `+6%` (`1.06` multiplier on rear wheel) and shift `frontWeightRatio` forward by `+0.015` due to rigid rear triangle and steeper XC-like geometry.
     - Ensure existing `REFERENCE_CASES` (`xc_hardtail_78` as hardtail, `trail_full_88` and `enduro_insert_92` as full-suspension) continue to pass all 12 benchmark thresholds with MAE `< 0.08` bar.
   - Include suspension type label (`Хардтейл` / `Двухподвес`) in `src/core/shareSummary.ts` when an MTB discipline is selected.
   - Keep `src/core/` 100% pure TypeScript with `@/*` path aliases and zero `any`.
3. **UI & Persistence (`src/`)**:
   - In Pro mode, when an MTB discipline (`mtb_xc`, `mtb_trail`, `mtb_enduro`, `mtb_dh`) is selected, render a clean segmented control **«Тип рамы МТБ»**: `Хардтейл` / `Двухподвес`.
   - Automatically set the sensible default when switching between `mtb_xc` (defaults to `hardtail`) and `mtb_trail`/`mtb_enduro`/`mtb_dh` (defaults to `full_suspension`), while preserving manual user override.
   - Persist `mtbSuspension` in storage (`user_data_v1`) with safe backward-compatible fallback for existing saved user profiles.
4. **Tests & Verification**:
   - Add unit tests in `src/core/__tests__/` verifying hardtail vs full-suspension rear pressure delta (`rearHardtail > rearFullSuspension` for identical rider/tire setup), default assignment per MTB discipline, share summary formatting, and full `referenceBenchmark.test.ts` pass.
