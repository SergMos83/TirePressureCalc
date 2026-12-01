# Current Task: Step 5 — UX Refinement (Numeric Steppers, Field Grouping & Full Bike Presets)

## Objectives
1. Extend `BikeProfile` in `src/types/calculator.ts` so a saved preset stores the complete form state:
   - Required: `riderWeightKg: number`, `gearWeightKg: number`, `surface: SurfaceType`.
   - Keep `CalculationInput['bike']` free of identity/ride context via `BikeSetup = Pick<BikeProfile, 'bikeType' | 'bikeWeightKg' | 'frontWheel' | 'rearWheel'>`.
2. Update `src/services/storage.ts` to persist and validate the extended `BikeProfile` fields:
   - `riderWeightKg` (positive number), `gearWeightKg` (non-negative number), `surface` (known `SurfaceType`).
   - Backward compatible: presets saved by older versions fall back to the profile rider weight / `DEFAULT_INPUT` gear weight and surface instead of being dropped.
3. Refactor `src/components/CalculatorForm.tsx`:
   - Group 1 — numeric fields first: `Вес райдера, кг`, `Вес велосипеда, кг`, `Вес снаряжения, кг`, `Ширина покрышки, мм`.
   - Group 2 — `<select>` fields second: `Тип велосипеда`, `Диаметр колеса`, `Тип камеры`, `Покрытие`.
   - Each numeric field becomes a centered compact stepper: `[ − ] [ w-20 centered input ] [ + ]`.
     - `−` / `+` are `type="button"`, `h-10 w-10`, bordered/rounded.
     - Step is `0.5`, clamped to the field `min`/`max` and rounded to 1 decimal place (`Math.round(v * 10) / 10`).
     - Center input is `w-20 h-10 text-center font-medium` with `inputMode="decimal"`; free typing still supported.
   - `SelectField` stays clean and full-width below the numeric group.
4. Update `src/App.tsx` preset management:
   - "Сохранить новый" writes the whole form (`bikeType`, `bikeWeightKg`, `frontWheel`, `rearWheel`, `riderWeightKg`, `gearWeightKg`, `surface`) into the new `BikeProfile`.
   - Selecting a saved bike restores every field into `CalculationInput`.
   - When a saved bike is active (`selectedBikeId !== null`), show compact actions:
     - "Обновить" — overwrite the selected preset with the current form values and persist.
     - "Переименовать" — `window.prompt` prefilled with the current name, then persist.
     - "Удалить" — `window.confirm`, remove the preset, reset `lastSelectedBikeId` to `null`, persist.
5. Verify compilation (`npm.cmd run build`) and lint (`npm.cmd run lint`), then log Step 5 in `AGENT_LOG.md`.

