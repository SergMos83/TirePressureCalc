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

## 2026-12-01 — Step 2 (re-verified): Data Schema & Default Constants
- Files created: —
- Files modified: `TASK.md`, `AGENT_LOG.md`
- Summary: Confirmed that Step 2 is already implemented — `src/types/calculator.ts` declares the full domain model (`BikeType`, `SurfaceType`, `TubeType`, `WheelDiameter`, `PressureUnit`, `WheelSpec`, `BikeProfile` + `BikeSetup`, `CalculationInput`, `PressureResult`, `UserStorageSchema`) and `src/core/defaults.ts` exports the Russian option lists plus `DEFAULT_INPUT` and `DEFAULT_USER_STORAGE`; by the product decision the code was left untouched and the three deviations from the literal spec (`BikeProfile` ride-context fields, the `BikeSetup` alias instead of `Omit<BikeProfile, 'id' | 'name'>`, and `DEFAULT_USER_STORAGE` instead of `DEFAULT_STORAGE_DATA`) are now documented in `TASK.md` and in this entry.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 33 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: `npm.cmd` is not on `PATH` in the agent shell — commands were run with `PATH` prefixed by `C:\Users\Sergio\AppData\Local\nodejs-portable` (`.clinerules` §4).

## 2026-12-01 — Step 7: Telegram CloudStorage, Theme Params & Haptics (TASK.md "Step 3")
- Files created: `src/telegram/cloudStorage.ts`
- Files modified: `TASK.md`, `index.html`, `src/index.css`, `src/App.tsx`, `src/components/CalculatorForm.tsx`, `src/components/ResultDisplay.tsx`, `src/services/storage.ts`, `src/telegram/webApp.ts`, `AGENT_LOG.md`
- Summary: `initTelegramWebApp()` now mounts `themeParams` and binds it to CSS variables (`themeParams.mountSync()` + `themeParams.bindCssVars()`, both `isAvailable()`-guarded), so Telegram's palette lands on `<html>` as `--tg-theme-*`; `triggerHapticImpact()` / `triggerHapticNotification()` wrap `hapticFeedback` with availability checks and `try/catch`, and are wired to the −/+ steppers (light impact) and to "Рассчитать" / "Сохранить новый" (success notification). Persistence now prefers Telegram `cloudStorage` (`getItem`/`setItem`, plus `deleteItem` for the oversize case) through the new `src/telegram/cloudStorage.ts` wrapper and falls back to `localStorage` in a desktop browser, with a UTF-8 byte check against the 4096-byte limit; all schema validation/migration is unchanged. The UI dropped its hard-coded slate palette for `app-*` tokens backed by the five requested `--tg-theme-*` variables (dark/light fallbacks, `@theme inline`), and `<html lang="ru">` was set.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 34 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: Verified with throwaway probes (deleted afterwards): (a) an SSR run of `@/services/storage` against a stubbed `window` confirmed `utf8ByteLength` matches `Buffer.byteLength` (Cyrillic/emoji), defaults for missing/corrupt/`version: 2` data, localStorage round-trip, legacy-preset migration, and that an oversize payload (4629 bytes) still persists; (b) a second SSR run with `@telegram-apps/sdk` aliased to a stub confirmed the bootstrap sets theme params/CSS vars, haptics forward `light`/`success` and stay silent when unsupported, small payloads go to CloudStorage only, an existing cloud value wins over localStorage, a failing cloud write falls back to localStorage, and an oversize payload skips the cloud **and deletes the stale cloud copy** — the probe caught a real bug here (an outdated cloud value used to shadow the newer local data). Built CSS was inspected to confirm the utilities emit `var(--tg-theme-…)` and that `lang="ru"` reaches `dist/index.html`.

## 2026-12-01 — Step 8: 32"/24"/20" Wheels & Drift-Free mm/inch Tire Width (TASK.md "Step 4")
- Files created: `src/core/tireWidth.ts`
- Files modified: `TASK.md`, `src/types/calculator.ts`, `src/core/defaults.ts`, `src/core/calculator.ts`, `src/services/storage.ts`, `src/components/CalculatorForm.tsx`, `src/App.tsx`, `AGENT_LOG.md`
- Summary: `WheelDiameter` now includes `'32' | '24' | '20'` (option labels `32" (686 мм)`, `24" (507 мм)`, `20" (406 мм)`) with air-volume multipliers `0.94` / `1.12` / `1.25` added to the pure model, and the new `TireWidthUnit` (`'mm' | 'in'`) is stored as the optional `preferredTireWidthUnit` (`DEFAULT_USER_STORAGE` → `'mm'`) with safe validation/migration in `storage.ts`. `CalculatorForm` gained `tireWidthUnit` / `onTireWidthUnitChange` props and a compact `мм | дюймы` segmented toggle (light haptic on switch) next to the tire width label; the new `TireWidthField` keeps `tireWidthMm` untouched while only the display changes, and converts strictly on user input (mm: integer display, step 1, clamp 18–120; inches: `(mm / 25.4).toFixed(2)`, step 0.05, clamp 0.70–4.75, stored as `Math.round(inches * 25.4 * 10) / 10`).
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 35 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: Verified with a throwaway SSR probe (deleted afterwards): 28 mm shows as `1.10 in`, inch steps `+0.05` / `−0.05` from 28 mm → `29.2` / `26.7` mm, clamps hold at both ends, manual input clamps (`5` model → 18 mm, `9 in` → 120.7 mm) while empty/garbage keeps the previous width, and MTB 40 mm pressures become 3.0/3.4 bar (32"), 3.5/4.1 bar (24") and 4.0/4.6 bar (20") versus 3.1/3.6 bar on 29". Storage probes confirmed legacy payloads without the field (and an invalid `preferredTireWidthUnit`) load with `'mm'`, and a preset using the new diameters round-trips with `preferredTireWidthUnit: 'in'` intact.

## 2026-12-01 — Step 9: Mobile Result Visibility & Auto-Scroll (TASK.md "Step 4.1")
- Files created: — (a temporary SSR probe `src/__probe.tsx` + `.probe-out/` were used for verification and deleted)
- Files modified: `TASK.md`, `src/components/CalculatorForm.tsx`, `src/App.tsx`, `AGENT_LOG.md`
- Summary: `<ResultDisplay />` no longer sits below the fold — `CalculatorForm` gained a presentational `children?: ReactNode` slot rendered right above the «Рассчитать» submit button, and `App.tsx` now renders the result through it inside a `<div className="scroll-mt-4" ref={resultRef}>` wrapper (only while `result !== null`, so the empty state adds no extra `gap-4`). `handleSubmit()` finishes with `requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))`, so a fresh result is smoothly scrolled into view and the button is simply pushed down.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 35 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: A throwaway SSR probe (deleted afterwards) confirmed the DOM order `fields → result («Переднее колесо») → «Рассчитать»`, that the `scroll-mt-4` wrapper is present with a result and absent without one, and that the form still renders standalone without children. Existing behaviour kept intact: the success haptic, `saveUserData()` on submit, and result clearing on any form edit (which also removes the wrapper).

## 2026-12-01 — Step 10: Comma Decimal Separator in All Numeric Inputs (TASK.md "Step 4.2")
- Files created: — (a temporary SSR probe `src/__probe.tsx` + `.probe-out/` were used for verification and deleted)
- Files modified: `TASK.md`, `src/core/tireWidth.ts`, `src/components/CalculatorForm.tsx`, `AGENT_LOG.md`
- Summary: Russian mobile keypads type `,` as the decimal separator, so `2,25` / `75,5` used to be dropped to `2` / `75` (`Number('2,25')` → `NaN`); `src/core/tireWidth.ts` now exports the pure helpers `normalizeDecimalSeparator` (`raw.trim().replace(',', '.')`), `sanitizeDecimalText` (keeps digits + a single separator, preserving the separator as typed and surviving a half-typed `2,` while dropping letters/signs/extra separators) and `parseDecimalInput` (`number | null`), and `parseTireWidthInput` parses through them. `CalculatorForm` sanitizes on every keystroke of the rider / bike / gear weight fields and of the tire width field in both `мм` and `дюймы` (still `type="text"` + `inputMode="decimal"`, so the mobile comma key is not blocked), with `parseNumberDraft` keeping the old semantics (cleared → `0`, malformed → previous value). Stepper `−` / `+` buttons, their `0.5` / `1 mm` / `0.05 in` steps, the clamping and the haptics are untouched.
- Build: ok (`npm.cmd run build` → `tsc -b` + `vite build`, 35 modules; `npm.cmd run lint` → 0 errors / 0 warnings)
- Notes: A throwaway SSR probe (deleted afterwards) verified the helpers (`'75,5'` → `75.5`, `'28,5'` mm → `29` mm, `'2,25'` in → `57.2` mm, `'4,8'` in → `120.7` mm, `','` keeps the fallback width, `'abc'` → `''`, `'1,2,3'` → `'1,23'`, `'-5'` → `'5'`) and the rendered form (4 numeric inputs, all `type="text"` + `inputmode="decimal"`, 10 `type="button"` = 8 steppers + 2 unit-toggle, width shown as `28`). TypeScript stays strict (`number | null` instead of `any`), and no other numeric input exists in the app.





