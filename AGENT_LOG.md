# AGENT_LOG

Краткий журнал завершённых задач. Подробные записи v1.0 — `docs/AGENT_LOG_v1.md`.

Формат: `date — step: title` / files / summary. **Не более 4 строк на шаг**
(см. `.clinerules` §5); подробные описания живут в `docs/`.

---

## v1.0 — сводка (Steps 1–12, подробно в `docs/AGENT_LOG_v1.md`)
- Стек: React + Vite + TypeScript + Tailwind v4, алиас `@/*`, чистый `src/core`, `npm.cmd`, GitHub Pages deploy.
- Домен и хранение: 17 дисциплин, пресеты байков, Telegram CloudStorage → localStorage с миграциями, Pro-режим, тема и haptics.
- Физика: коэффициентная модель → torus-volume contact-patch (`P = K·L^0.68 / W_eff`), guardrails (1.1/0.75/0.3 bar, hookless 5 bar, ёмкость по ширине), Charles's Law.
- Фичи: Stars-донаты + Vercel Edge invoice/webhook, share-digest `Посчитано в @BikeTPCbot`, мм/дюймы, запятая как разделитель.
- Тесты: Golden Master (23 сценария) + Stars suite; `npm.cmd test` / `lint` / `build` зелёные.

## 2026-12-02 — v2.0 Step 1: Industry Reference Dataset & Calibration Benchmark
- Files: созданы `src/core/referenceDataset.ts`, `src/core/__tests__/referenceBenchmark.test.ts`; изменён `AGENT_LOG.md`.
- Summary: 12 проверенных индустриальных бенчмарков (SILCA / SRAM AXS / Wolf Tooth / Frank Berto) + `toCalculationInput()` и suite с таблицей отклонений и MAE; базовая точность v1.0 — 0.269 bar, 2/12 в допуске.
- Build: ok

## 2026-12-02 — v2.0 Step 2: Torus-Volume & Contact-Patch Physics Core
- Files: изменены `src/core/calculator.ts`, `src/core/referenceDataset.ts`, `src/core/__tests__/calculator.test.ts`, `src/core/__tests__/referenceBenchmark.test.ts`.
- Summary: anchor-таблица заменена непрерывной моделью `P = 11.858·L^0.68 / W_eff × (622/BSD)^0.35 × f_chassis` (ETRTO-обода, плавный tubeless-переход, профили дисциплин); все guardrails сохранены, MAE 0.269 → 0.023 bar, 12/12 в допуске.
- Build: ok (55/55 тестов)

## 2026-12-02 — v2.0 Step 3: MTB Suspension Type (Hardtail / Full-Suspension) & Log Archiving
- Files: созданы `docs/AGENT_LOG_v1.md`, `src/core/__tests__/mtbSuspension.test.ts`; изменены `src/types/calculator.ts`, `src/core/defaults.ts`, `src/core/calculator.ts`, `src/core/referenceDataset.ts`, `src/core/shareSummary.ts`, `src/core/inputState.ts`, `src/services/storage.ts`, `src/components/CalculatorForm.tsx`, `src/App.tsx`, `src/core/__tests__/calculator.test.ts`, `AGENT_LOG.md`, `.clinerules`.
- Summary: добавлен `mtbSuspension` с дефолтами по дисциплине (XC — хардтейл, trail/enduro/DH — двухподвес), поправка физики (+6% нагрузки на заднее колесо, +0.015 к frontWeightRatio), сегмент «Тип рамы МТБ» в Pro-режиме, миграция в storage `user_data_v1` и строка `🔧 Рама:` в share-сводке; `mtb_xc` пере-калиброван 0.92 → 0.90 (MAE остаётся 0.023 bar, 12/12 в допуске). Лог v1.0 вынесен в `docs/`, `.clinerules` §5 ограничивает запись 4 строками.
- Build: ok (62/62 тестов, lint 0 ошибок, `vite build` 39 модулей)

## 2026-12-02 — v2.0 Step 4: Rim Inflation Toggle & Multi-Machine Node Path
- Files: создан `src/core/__tests__/rimInflation.test.ts`; изменены `src/types/calculator.ts`, `src/core/defaults.ts`, `src/core/calculator.ts`, `src/core/inputState.ts`, `src/services/storage.ts`, `src/components/CalculatorForm.tsx`, `src/components/ResultDisplay.tsx`, `.clinerules`, `AGENT_LOG.md`.
- Summary: `estimateRimInflation` (по умолчанию `true`) в типах, state, `user_data_v1` и движке — при `false` считается `W_eff = W_nom`; в `CalculationResult` добавлены `effectiveFrontWidthMm`/`effectiveRearWidthMm`, в Pro-режиме чекбокс «Учитывать раздутие от обода» и подпись фактической ширины; `.clinerules` §4 ищет портативный Node в обеих папках.
- Build: ok (69/69 тестов, lint 0 ошибок, `vite build` ok)

## 2026-12-02 — v2.0 Step 5: v2 Stress-Matrix Suite Fixed Against the Real API
- Files: изменены `src/core/__tests__/v2StressMatrix.test.ts`, `AGENT_LOG.md`.
- Summary: 12 стресс-сценариев переписаны на действующий API (`calculateTirePressure` + `CalculationInput`/`WheelSpec` вместо несуществующих `calculatePressure`/`validateInput`/`TireInput`), добавлены проверки safety-window, hookless-капа, клампов ширины/веса/температуры и монотонности.
- Build: ok (81/81 тестов, lint 0 ошибок, `vite build` ok)

## 2026-12-02 — v2.0 Step 12: Feedback Flow in the Existing Bot Webhook & Mini App
- Files: созданы `server/feedback.ts`, `src/core/__tests__/feedback.test.ts`; изменены `server/stars-worker.ts`, `api/webhook.ts`, `src/telegram/webApp.ts`, `src/App.tsx`, `src/core/appInfo.ts`, `scripts/ts-alias-loader.mjs`, `vite.config.ts`, `server/README.md`, `AGENT_LOG.md`.
- Summary: тот же `/api/webhook` теперь ведёт и обратную связь — `/start` с клавиатурой (калькулятор + «🛠 Сообщить о баге / Идея»), `/feedback` / `/start feedback` / callback `start_feedback` с `force_reply`, пересылка `sendMessage`-заголовка `[UID:<id>]` + `copyMessage` на новую переменную Vercel `ADMIN_CHAT_ID` (опционально `WEB_APP_URL`) и ответ разработчика одним reply; без `ADMIN_CHAT_ID` поток молчит, Stars-ветки (`createInvoiceLink`, `pre_checkout_query`, `successful_payment`) не изменены, футер мини-приложения получил ссылку `t.me/BikeTPCbot?start=feedback`, а `vite.config.ts` отдаёт `base: '/'` только на Vercel (`VERCEL=1`) и сохраняет `'./'` для GitHub Pages.
- Build: ok (`npm test` 98/98, lint 0 ошибок / 0 предупреждений на 34 файлах, `tsc -b` + `vite build` 39 модулей).

## 2026-12-02 — v2.0 Step 13: Remove Redundant Bot Handle Captions from UI
- Files: изменены `src/components/ResultDisplay.tsx`, `AGENT_LOG.md`.
- Summary: убрана видимая подпись «Посчитано в @BikeTPCbot» под кнопкой «Скопировать для чата» (текст диджеста в `@/core/shareSummary` и его тесты не тронуты), отдельного футер-хэндла в `App.tsx` уже не было — внизу осталась только ссылка «Нашли баг или есть идея? Написать в бот».
- Build: ok (`npm.cmd test` 98/98, lint 0 ошибок / 0 предупреждений на 34 файлах, `tsc -b` + `vite build` 39 модулей).

## 2026-12-02 — v2.0 Step 14: Localized Header with Pro Mode Hint
- Files: изменены `src/App.tsx`, `AGENT_LOG.md`.
- Summary: заголовок переведён на русский (`Давление в покрышках`) и получил приглушённый подзаголовок «Расчёт по весу и покрышке — точная настройка в Pro»; `APP_TITLE` больше не импортируется в `App.tsx`.
- Build: ok (`npm.cmd test` 98/98, lint 0 ошибок / 0 предупреждений на 34 файлах, `tsc -b` + `vite build` 39 модулей)

<<<<<<< HEAD
## 2026-12-14 — v2.0 Step 15: VeloGarage Fire-and-Forget Telemetry
- Files: созданы `.env.example`, `src/types/telemetry.ts`, `src/utils/telemetry.ts`, `src/core/quickPresets.ts`, `src/core/bikeProfile.ts`, `src/core/resultFormat.ts`, `src/hooks/useSavedBikes.ts`, `src/components/QuickPresetsBar.tsx`, `src/core/__tests__/quickPresets.test.ts`; изменены `src/App.tsx`, `src/components/ResultDisplay.tsx`, `src/types/env.d.ts`, `AGENT_LOG.md`.
- Summary: `trackPressureEvent()` шлёт `POST ${VITE_API_BASE_URL}/api/v1/events` (keepalive, без await, `app_open` один раз за сессию через sessionStorage) с заголовком `x-telegram-init-data`; подключены `app_open`, `preset_select` (полоса «Шоссе 28 / Грэвел 40 / МТБ 2.25"») и `copy_result`, а App/ResultDisplay разнесены на чистые `core`-модули и хук, чтобы все файлы остались < 250 строк.
- Build: ok (`npm.cmd run build`, lint 0/0, 101/101 тестов)
=======
## 2026-12-03 — v2.0 Step 15: Pure Axle-Load Physics & Minivelo Calibration
- Files: изменены `src/core/calculator.ts`, `src/types/calculator.ts`, `src/core/shareSummary.ts`, `src/components/CalculatorForm.tsx`, `src/core/__tests__/{calculator,mtbSuspension,rimInflation,v2StressMatrix}.test.ts`, `AGENT_LOG.md`.
- Summary: убраны `chassisImpactFactor` (дисциплина задаёт только `frontWeightRatio` + 5 % разгрузку заднего колеса двухподвесом), введены кривая объёма `WIDTH_VOLUME_ANCHORS` вместо `WIDTH_EXPONENT`, BSD-показатель 0.35 → 0.15 по ширине и колоколообразная tubeless-кривая (2 % / 16 % на 38–48 мм / 7 % на 60 мм+); бенчмарк 12/12 (MAE 0.033 bar), minivelo 20"/59.7 мм — 1.9 / 2.2 bar.
- Build: ok (`npm.cmd test` 100/100, lint 0/0, `tsc -b` + `vite build`)

## 2026-12-03 — v2.1 Step 16: BMX/Dirt Impact Physics, Width-Aware Surface Roughness & Feedback Hardening
- Files: изменены `src/core/calculator.ts`, `src/core/referenceDataset.ts`, `server/feedback.ts`, `src/core/__tests__/{referenceBenchmark,feedback,calculator,mtbSuspension,v2StressMatrix}.test.ts`, `AGENT_LOG.md`; создан `src/core/__tests__/v21Physics.test.ts`.
- Summary: `impactFactor` (1.35/1.30/1.28 только для `bmx_race`/`bmx_park`/`dirt`, остальные 1.0), ширинозависимые `cobbles` (0.84→0.98) и `roots` (0.76→0.86) через `smoothstep`, плавный `referenceRimWidthMm` на 55–70 мм, кейсы `bmx_race_80` + `cargo_loaded_140` (14/14, MAE 0.043 bar); feedback больше не «молчит» без `ADMIN_CHAT_ID` и принимает только положительный числовой user id.
- Build: ok (`npm.cmd test` 112/112, lint 0/0 на 35 файлах, `tsc -b` + `vite build` 39 модулей)

## 2026-12-03 — v2.1 Step 17: Width Monotonicity Guardrail, Media Admin Replies & UI/Doc Polish
- Files: изменены `src/core/calculator.ts`, `server/feedback.ts`, `src/components/CalculatorForm.tsx`, `src/core/__tests__/{v21Physics,feedback,calculator}.test.ts`, `AGENT_LOG.md`.
- Summary: верхний спад tubeless-колокола растянут на 48–66 мм и добавлен гвард-минимум `(1 − discount)/G` (плато объёма 57–63 мм давало рост давления), ответ разработчика = заголовок `FEEDBACK_REPLY_PREFIX` + `copyMessage` (скриншоты без подписи), подсказка МТБ без «+5 %», JSDoc про экстраполяцию `bmx_park`/`dirt` от `bmx_race_80` и калибровку `cobbles` по SRAM.
- Build: ok (`npm.cmd test` 116/116, lint 0/0 на 35 файлах, `tsc -b` + `vite build` 39 модулей; бенчмарк 14/14, MAE 0.043 bar)

## 2026-12-03 — v2.2 Step 18: UI Polish (Presets, Rim Labels, Unified Wheels, Sticky Bar, Haptics)
- Files: созданы `src/components/StarIcon.tsx`, `src/components/result/StickyResultBar.tsx`, `src/components/result/pressureFormat.ts`, `src/hooks/useElementVisibility.ts`; изменены `src/components/{QuickPresetsBar,CalculatorForm,ResultDisplay,StarsSupportCard}.tsx`, `src/components/form/{WheelCard,controls}.tsx`, `src/App.tsx`, `src/telegram/webApp.ts`, `src/index.css`, `AGENT_LOG.md`.
- Summary: верхняя панель — 3 равные колонки (`Шоссе 28` / `Грэвел 40` / `МТБ 2.25"`, Минивело остался в списке дисциплин, `src/core` не тронут), подписи обода «С зацепом (Hooked) / Без зацепа (Hookless)» с amber-подсказкой hookless 5.0 BAR, переключатель «Одинаковые настройки для обоих колёс» с единой карточкой колеса, sticky-мини-бар `bottom-0 z-20` с `IntersectionObserver` на главной карточке результата, SVG-звезда `#F59E0B` вместо ⭐ и нативный хэптика-фолбэк через `window.Telegram.WebApp.HapticFeedback`.
- Build: ok (`npm.cmd test` 116/116, lint 0 ошибок / 0 предупреждений на 48 файлах, `tsc -b` + `vite build` 52 модуля)

## 2026-12-03 — v2.2 Step 19: Live Result, Larger Steppers & Non-Clipping Rim Labels
- Files: изменены `src/App.tsx`, `src/components/CalculatorForm.tsx`, `src/components/form/controls.tsx`, `src/components/form/WheelCard.tsx`, `AGENT_LOG.md`.
- Summary: результат пересчитывается через `useMemo` из текущего состояния (живые hero-карточка и sticky-бар), кнопка «Рассчитать» оставлена как scroll-to-result с `impactOccurred('light')`; − / + увеличены до `56/64 × 48 px` (температуры и массы переведены в одну колонку, иначе степпер не помещается), двухстрочные подписи обода больше не обрезаются (`min-h-[46px] h-auto leading-snug whitespace-normal`).
- Build: ok (`npm test` 116/116, oxlint 0 ошибок / 0 предупреждений, `tsc -b` + `vite build` 52 модуля)

## 2026-12-03 — v2.2 Step 20: Cargo Distribution Moved to Pro with SVG Card Selector
- Files: созданы `src/components/form/CargoLoadDiagram.tsx`, `src/components/form/CargoDistributionCards.tsx`; изменены `src/components/form/MassCard.tsx`, `src/components/CalculatorForm.tsx`, `src/App.tsx`, `AGENT_LOG.md`.
- Summary: «Распределение груза» теперь только в Pro — выпадающий список заменён сеткой карточек `min-h-[78px]` с inline-SVG (`viewBox 0 0 80 48`: колёса/рама/вилка, drop-bar для шоссе/грэвела/циклокросса, точка для МТБ/флэта, каргобайк с колёсами r=8 и корзинами) и подсветкой зоны акцентом `var(--tg-theme-button-color, #2563eb)` + `selectionChanged()`; Basic скрывает выбор и считает с дефолтом дисциплины.
- Build: ok (`npm test` 116/116, oxlint 0/0, `tsc -b` + `vite build` 54 модуля, разовая SSR-проба 16/16)







## 2026-12-03 — v2.3 Step 21: Seven Surface Types, Mud & the Cobblestone Fix
- Files: создан `src/core/__tests__/surfaces.test.ts`; изменены `src/types/calculator.ts`, `src/core/{defaults,calculator,inputState,referenceDataset}.ts`, `src/services/storage.ts`, `src/components/CalculatorForm.tsx`, `src/core/__tests__/{calculator,v21Physics,v2StressMatrix,mtbSuspension}.test.ts`, `TASK.md`, `AGENT_LOG.md`.
- Summary: баг `cobbles` (плато 0.98 от 34 мм давало гравийной 45 мм ~2.4 bar, как на сухом асфальте) заменён кривой `SURFACE_WIDTH_CURVES` 0.84@25 → 0.96@34 → 0.78@45 с жёстким капом 0.96 для ≥34 мм, поверхности сведены к 7 ключам (`mud_snow_sand` добавляет грязь, `gravel_light=0.88`, `mtb_trail=0.86`), миграция легаси-ключей `normalizeSurface()` в storage/форме + дефолтная поверхность по дисциплине (циклокросс → грязь).
- Build: ok (`npm.cmd test` 124/124, oxlint 0/0 на 51 файле, `tsc -b` + `vite build` 54 модуля; бенчмарк 14/14, MAE 0.043 → 0.025 bar).

## 2026-12-03 — v2.2.1 Step 22: Share Width Units, PSI Rounding & CTA Cleanup
- Files: изменены `src/core/shareSummary.ts`, `src/core/tireWidth.ts`, `src/core/defaults.ts`, `src/components/ResultDisplay.tsx`, `src/components/result/TireCrossSection.tsx`, `src/components/result/pressureFormat.ts`, `src/components/CalculatorForm.tsx`, `src/App.tsx`, `AGENT_LOG.md`.
- Summary: строка покрышек в сводке — `29" × 2.25"` / `20" × 43.7 мм` (диаметр колеса + ширина в активной единице, при разных колёсах две строки, в Pro с раздутием `обод 30 мм`), hero-карточка и кросс-секция показывают номинал → факт в мм/дюймах, psi везде выводится из округлённого bar (`3.1 bar → 45 psi`), `city` переименован в «Городской / Минивело / Складной», нижняя кнопка «Рассчитать» удалена (вес райдера сохраняется при правке).
- Build: ok (oxlint 0 ошибок / 0 предупреждений на 51 файле, `tsc -b` + `vite build` 54 модуля)

## 2026-12-03 — v2.4 Step 23: Multi-Language UI (9 Locales) & Locale Default Units
- Files: созданы `src/core/i18n.ts`, `src/core/__tests__/i18n.test.ts`; изменены `src/types/calculator.ts`, `src/core/{defaults,shareSummary,thermalAlerts,tireWidth}.ts`, `src/services/storage.ts`, `src/telegram/webApp.ts`, `src/App.tsx`, `src/components/{CalculatorForm,ResultDisplay,StarsSupportCard,QuickPresetsBar}.tsx`, `src/components/form/{MassCard,WheelCard,CargoDistributionCards,controls}.tsx`, `src/components/result/{StickyResultBar,AxleSplitGauge,TireCrossSection}.tsx`, `server/feedback.ts`, `src/core/__tests__/feedback.test.ts`, `AGENT_LOG.md`.
- Summary: типизированный `Record<Locale, TranslationDict>` на 9 языков (ru/en/de/fr/es/it/zh/ja/ko) с `resolveLocale()` (префикс кода, fallback `en`), `getDefaultPressureUnitForLocale()` (bar для ru/de/fr/es/it, psi для en/zh/ja/ko), локализованными `get*Options(locale)`, `formatCalculationSummary(..., locale)` и thermal-предупреждениями; в `<header>` добавлен компактный переключатель языка с сохранением в `user_data_v1` (`locale?`, `preferredUnit?` резолвится из Telegram `language_code`); бот отвечает на языке `from.language_code`, несёт `LANG:` в админ-шапке для ответа и оставляет админ-сообщения русскими.
- Build: ok (`npm.cmd test` 144/144, oxlint 0/0 на 53 файлах, `tsc -b` + `vite build` 55 модулей).
>>>>>>> 90ad959a9da1c6a55d6a35e84685b678b0e62eb2


