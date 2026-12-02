# TASK.md — Step 12: Calibrate Width Curve Anchors (47–76 mm) & Wet Asphalt Coefficient

## Goal
Fix under-inflated tire pressures on wide gravel and MTB tires (50–65 mm) on dry and wet tarmac without breaking narrow road, BMX, cargo, or fatbike benchmarks.

## Root Cause
In `src/core/calculator.ts`, `WIDTH_CURVE_ANCHORS` has an artificial cliff between `47 mm` (`0.458`) and `53 mm` (`0.316`) (−31% drop over 6 mm), followed by an almost flat segment to `62 mm` (`0.3105`). Combined with `wet_asphalt: 0.95`, a 55 mm MTB XC setup at 71 kg drops to `1.4 / 1.6 bar` instead of `1.6–1.8 bar`.

## Required Changes

### 1. `src/core/calculator.ts` — Smooth `WIDTH_CURVE_ANCHORS` (47–76 mm)
Update only the 47–76 mm anchors so the curve decreases smoothly and monotonically (keep all other anchors unchanged):
- `47`: `0.472` (was `0.458`)
- `53`: `0.365` (was `0.316`)
- `62`: `0.335` (was `0.3105`)
- `76`: `0.255` (was `0.25`)

### 2. `src/core/calculator.ts` — Refine `SURFACE_COEFFICIENTS` & `BIKE_TYPE_COEFFICIENTS`
- Set `wet_asphalt: 0.97` (was `0.95`) so wet tarmac applies a realistic −3% adjustment instead of −5% on wide casings.
- Keep `gravel: 0.94` and set `mtb_xc: 0.98` (was `1.02`) so identical 55 mm tires on tarmac stay within ~4% across Gravel and MTB XC instead of diverging artificially by frame label.
- Do NOT touch UI components, storage schemas, or other discipline coefficients (`bmx_*`, `cargo`, `fat`, `road`, etc.).

### 3. `src/core/__tests__/calculator.test.ts` — Update & Add Golden Master Tests
- Adjust existing `expectBetween` ranges where the smoothed 53–62 mm curve raises wide-tire tarmac/trail outputs slightly:
  - 55 mm Gravel/XC tarmac (`93 kg`): `1.75–2.05 bar` front / `1.95–2.25 bar` rear; rough gravel: `1.45–1.75 bar` front / `1.65–1.95 bar` rear.
  - 61 mm MTB tarmac (`83 kg`): `1.70–1.95 bar` front / `1.90–2.15 bar` rear; trail: `1.40–1.65 bar` front / `1.60–1.85 bar` rear.
  - BMX Park (`60 mm`, `85 kg`): `3.6–4.5 bar` front / `4.5–5.7 bar` rear.
- Add new Golden Master test cases:
  1. **MTB XC 55 mm on Wet & Dry Tarmac (`61 kg` rider + `10 kg` bike, tubeless, 29"):**
     - `wet_asphalt`: `1.55–1.75 bar` front / `1.75–1.95 bar` rear.
     - `dry_asphalt`: `1.60–1.85 bar` front / `1.80–2.05 bar` rear.
     - Parity check: `gravel` vs `mtb_xc` on the same 55 mm tire on `dry_asphalt` diverges by `<= 10%`.
  2. **MTB Trail 61 mm on Dry Tarmac (`71.5 kg` rider + `9.5 kg` bike + `2 kg` gear, tubeless, 29"):** `1.70–1.90 bar` front / `1.90–2.10 bar` rear.
  3. **Width Curve Monotonicity & No-Cliff Check (`47 mm > 53 mm > 62 mm > 76 mm`):** verify strictly decreasing pressure with `< 30%` drop between 47 mm and 53 mm.

## Acceptance Criteria
1. `npm test`, `npm run lint`, and `npm run build` pass with zero errors and zero warnings.
2. `src/core/` remains 100% pure TypeScript (no React, DOM, or Telegram SDK imports, no `any`).
3. Append **Step 12** summary and benchmark numbers to `AGENT_LOG.md`.
