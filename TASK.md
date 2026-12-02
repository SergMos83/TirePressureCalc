## v2.0 Step 4: Rim Inflation Toggle ("Measured vs Nominal Width") & Multi-Machine Dev Config

### Goal
Allow Pro-mode users to toggle whether the v2.0 physics engine calculates rim-induced tire ballooning (`estimateRimInflation`, enabled by default) or treats the entered tire width as an exact caliper-measured width (`W_eff = W_nom`), display the resulting effective width in Pro mode, and support both workstation Node paths in `.clinerules`.

### Requirements
1. **Multi-Machine Node Path in `.clinerules`**:
   - Update `.clinerules` so `PATH` prepends whichever directory exists on the current machine (`C:\Users\sergm\AppData\Local\nodejs-portable` or `C:\Users\Sergio\AppData\Local\nodejs-portable`) before running `npm` commands.
2. **Core Physics & State (`src/core/`, `src/types/`)**:
   - Add `estimateRimInflation?: boolean` (defaults to `true`) to `CalculationInput` and `BikeProfile`.
   - In `src/core/calculator.ts`:
     - When `estimateRimInflation !== false` (default), compute `W_eff` from nominal tire width and inner rim width as in Step 2.
     - When `estimateRimInflation === false` (caliper-measured mode), bypass rim-width ballooning adjustment so `W_eff = W_nom` directly.
   - Return `effectiveFrontWidthMm` and `effectiveRearWidthMm` (rounded to `0.1` mm) in `CalculationResult`.
   - Keep `src/core/` 100% pure TypeScript with `@/*` path aliases and zero `any`.
3. **Pro-Mode UI & Storage (`src/components/`, `src/services/storage.ts`, `src/App.tsx`)**:
   - In Pro mode (near the tire/rim width inputs), add a compact checkbox/toggle: **«Учитывать раздутие от обода»** (checked by default).
   - When checked, display a subtle caption showing the calculated effective width (e.g., `Факт. ширина на ободе: 43.2 мм` or `43.2 / 44.0 мм`). When unchecked, show a brief hint `Используется фактический замер ширины` so the user knows rim ballooning is bypassed.
   - Keep Basic mode clean (always uses `estimateRimInflation: true` without showing the toggle).
   - Persist `estimateRimInflation` in `user_data_v1` with backward-compatible default `true`.
4. **Tests & Verification**:
   - Add unit tests verifying that `estimateRimInflation: false` sets `effectiveFrontWidthMm === frontTireWidthMm` regardless of rim width, while `estimateRimInflation: true` adjusts `effectiveFrontWidthMm` on non-reference rims, and verify all 12 cases in `referenceBenchmark.test.ts` remain green.
