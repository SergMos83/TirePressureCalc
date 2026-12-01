# AGENT_LOG

Chronological log of completed tasks. New entries are appended at the end.
Format: `date — step: title` / files / summary (see `.clinerules`).

---

## 2026-12-01 — Step 1: Rules & Project Configuration
- Files created: `src/core/appInfo.ts`
- Files modified: `.clinerules`, `TASK.md`, `vite.config.ts`, `tsconfig.app.json`, `src/index.css`, `src/App.tsx`, `index.html`, `.gitignore`
- Files removed: `src/App.css`, `src/assets/hero.png`, `src/assets/react.svg`, `src/assets/vite.svg`, `public/icons.svg` (and the now empty `src/assets/`)
- Summary: Locked in the mandatory agent rules (TypeScript/no `any`, Tailwind-only styling, `@/*` alias, core decoupling, `npm.cmd` CLI usage, `TASK.md`/`AGENT_LOG.md` workflow) and configured the tooling: Tailwind v4 via `@tailwindcss/vite`, `@` → `./src` alias in Vite + `tsconfig.app.json`, `base: './'` for GitHub Pages, and a minimal "Tire Pressure Calc — Ready" screen. Vite boilerplate was removed and `.env` is now ignored by git.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 17 modules; `npm.cmd run lint` → 0 errors/warnings)
- Notes: `node` is not on `PATH` in this environment; commands were run with `PATH` prefixed by `C:\Users\Sergio\AppData\Local\nodejs-portable`.

## 2026-12-01 — Step 2: Data Types & Default Constants
- Files created: `src/types/calculator.ts`, `src/core/defaults.ts`
- Files modified: `TASK.md`, `tsconfig.app.json`, `AGENT_LOG.md`
- Summary: Added the domain model (`BikeType`, `SurfaceType`, `TubeType`, `WheelDiameter`, `PressureUnit`, `WheelSpec`, `BikeProfile`, `CalculationInput`, `PressureResult`, `UserStorageSchema` as pure type declarations) and a React/SDK-free `src/core/defaults.ts` with Russian option lists (`BIKE_TYPE_OPTIONS`, `SURFACE_TYPE_OPTIONS`, `TUBE_TYPE_OPTIONS`, `WHEEL_DIAMETER_OPTIONS`), the road `DEFAULT_INPUT` preset and `DEFAULT_USER_STORAGE` (version 1). `tsconfig.app.json` now enables `strict: true` to match the mandatory strict-typing rule.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 17 modules; `tsc -b --force` clean; `npm.cmd run lint` → 0 errors/warnings)
- Notes: New modules are not yet imported by UI code (bundle unchanged); they are covered by `tsc -b` because `include` is `["src"]`.

## 2026-12-01 — Step 3: Core Calculation Logic & Storage Service
- Files created: `src/core/calculator.ts`, `src/services/storage.ts`
- Files modified: `TASK.md`, `AGENT_LOG.md`
- Summary: Added the pure coefficient-based pressure model in `src/core/calculator.ts` (`calculateTirePressure`, `barToPsi`) — total load clamped to ≥30 kg, `baseBar = totalWeightKg * 1.82 / max(18, tireWidthMm)`, tube/surface/bike-type/diameter multipliers, front `0.92` / rear `1.06` axle split, BAR clamped to `[0.8, 9.0]` and rounded to 1 decimal, PSI derived from the clamped unrounded BAR and rounded to an integer; the module imports only types. Added `src/services/storage.ts` with async `loadUserData()` / `saveUserData()` over `localStorage` (key `tire_calc_user_data_v1`), type-guard validation of `version === 1` and the full structure (invalid bikes are dropped, not fatal), and a deep-cloned `DEFAULT_USER_STORAGE` fallback for missing/corrupt/incompatible data — API is Promise-based and `src/services` is not `src/core`, so it is ready for a Telegram CloudStorage swap.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 17 modules; `npm.cmd run lint` → 0 errors/warnings)
- Notes: Formula sanity-checked with throwaway Node scripts (deleted afterwards): 75 kg rider + 9 kg road bike on 28 mm dry asphalt/tubes → front 5.0 bar / 73 psi, rear 5.8 bar / 84 psi; 40 mm gravel tubeless → 2.6 / 2.9 bar; 110 kg MTB 62 mm on roots → 2.0 / 2.3 bar; clamp edges verified (9.0 bar max, 0.8 bar min). Storage verified for missing key, corrupt JSON, `version: 2`, partial/invalid bike entries, and an unserializable payload (save never throws).

## 2026-12-01 — Step 4: Minimalist UI Components & App Assembly
- Files created: `src/components/CalculatorForm.tsx`, `src/components/ResultDisplay.tsx`, `src/telegram/webApp.ts`
- Files modified: `src/App.tsx`, `TASK.md`, `AGENT_LOG.md`
- Summary: Built the Stage 1 single screen: a controlled `CalculatorForm` (rider/bike/gear weights, bike type, wheel diameter, 18–120 mm tire width, tube and surface selects taken from `@/core/defaults`; diameter/width/tube edits are mirrored to `frontWheel` + `rearWheel`) and a plain two-column `ResultDisplay` with a BAR ⇄ PSI toggle. `App.tsx` restores the profile via `loadUserData()` (rider weight, unit, saved bikes, last selected bike), renders the preset `<select>` / "Сохранить байк" (`window.prompt`) / "Сброс" bar, runs `calculateTirePressure` on submit and persists state through `saveUserData()`. The Telegram bootstrap lives in the new `src/telegram/webApp.ts` wrapper (`isTMA()` + SDK `init()` + `miniApp` / `viewport` mounts, every call guarded), keeping `@telegram-apps/sdk` out of components per `.clinerules` §3; `src/core/appInfo.ts` is kept because `APP_TITLE` is used in the header.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 33 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: Server-render smoke test (temporary `vite build --ssr` entry, deleted afterwards) confirmed both components render correctly (75 kg / 9 kg road preset → form values 75 / 9 / 0 / 28 mm, result 5.0 / 5.8 bar ≈ 73 / 84 psi, `null` result renders nothing). Number inputs keep the raw text in local state so half-typed decimals (`72.`) survive, while preset/reset updates still reach them; any form edit clears a stale result.

## 2026-12-01 — Step 5: UX Refinement (Numeric Steppers, Field Grouping & Full Bike Presets)
- Files created: — (temporary SSR smoke entries were used for verification and deleted)
- Files modified: `TASK.md`, `src/types/calculator.ts`, `src/services/storage.ts`, `src/components/CalculatorForm.tsx`, `src/App.tsx`, `AGENT_LOG.md`
- Summary: `BikeProfile` now stores the full form state (`riderWeightKg`, `gearWeightKg`, `surface`) while `CalculationInput['bike']` uses the new `BikeSetup = Pick<BikeProfile, 'bikeType' | 'bikeWeightKg' | 'frontWheel' | 'rearWheel'>`; `storage.ts` validates the new fields (`isNonNegativeNumber` helper) and falls back to the profile rider weight / `DEFAULT_INPUT` gear weight and surface for presets saved by older versions. `CalculatorForm` is regrouped into numeric-first (rider, bike, gear, tire width) and select-second (bike type, diameter, tube, surface) sections, with every numeric field turned into a centered `[ − ] [ w-20 input ] [ + ]` stepper (`0.5` step, clamped to min/max, rounded to 1 decimal, `type="button"` buttons, `inputMode="decimal"` input that still accepts free typing). `App.tsx` saves/restores the whole form per preset and shows compact "Обновить" / "Переименовать" (`window.prompt`) / "Удалить" (`window.confirm`, clears `lastSelectedBikeId`) actions for the active preset next to "Сохранить новый" and "Сброс".
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 33 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: Verified with throwaway SSR smoke entries (deleted afterwards): the form renders labels in the new order (`Вес райдера → Вес велосипеда → Вес снаряжения → Ширина покрышки → Тип велосипеда → Диаметр колеса → Тип камеры → Покрытие`) with 8 stepper buttons and values 75 / 9 / 0 / 28; `loadUserData()` migrates a legacy preset (no ride context) to `riderWeightKg: 82` (profile value), `gearWeightKg: 0`, `surface: 'dry_asphalt'`, keeps valid stored values (`90.5 / 4 / 'roots'`) and sanitizes invalid ones (`-1 / -5 / 'lava'` → defaults), and `saveUserData()` round-trips the extended fields.

## 2026-12-01 — Step 6: GitHub Pages Auto-Deploy Workflow
- Files created: `.github/workflows/deploy.yml`
- Files modified: `TASK.md`, `AGENT_LOG.md`
- Summary: Added a two-job GitHub Actions pipeline that deploys the static bundle to GitHub Pages on every push to `main` (plus `workflow_dispatch`): `build` checks out the repo, sets up Node.js 22 with the `npm` cache, runs `npm ci` + `npm run build`, and uploads `./dist` via `actions/upload-pages-artifact@v3`; `deploy` waits on `build` and publishes with `actions/deploy-pages@v4` into the `github-pages` environment. Permissions are `contents: read` / `pages: write` / `id-token: write`, and the `pages` concurrency group keeps a single non-cancelling deployment in flight. No application code changed.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 33 modules, output `dist/index.html` + `dist/assets/index-*.css|js`)
- Notes: Local Node used for verification is `v22.23.5`, matching the workflow's `node-version: 22`. GitHub still requires a one-time manual switch in **Settings → Pages → Source = GitHub Actions** for the first deploy to succeed.


