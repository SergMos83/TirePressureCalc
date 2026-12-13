import type {
  BikeType,
  CalculatorMode,
  CasingType,
  Locale,
  LuggageDistribution,
  MtbSuspension,
  PressureUnit,
  RidePriority,
  RimMaterial,
  RimType,
  SurfaceType,
  TireWidthUnit,
  TubeType,
  WheelDiameter,
} from '@/types/calculator'

/**
 * Multi-language support of the calculator.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no Telegram SDK. It owns
 * the language-code resolution, the locale-based default pressure unit and the
 * typed translation dictionary the UI, the share digest and the thermal warnings
 * read from.
 *
 * A dictionary is a `Record<Locale, TranslationDict>`, so TypeScript fails the
 * build as soon as one locale misses a string — a partially translated release
 * cannot ship.
 */

/** UI languages of the app (`LOCALE_OPTIONS` holds their native captions). */
export type { Locale }

/** Pro-mode discipline categories of the grouped `<select>`. */
export type BikeTypeGroupId = 'road_track' | 'gravel_cross' | 'mtb' | 'extreme' | 'other'

/** One entry of the language switcher. */
export interface LocaleOption {
  readonly value: Locale
  readonly label: string
}

/** Language switcher options, in display order, captioned in their own script. */
export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { value: 'ru', label: 'RU' },
  { value: 'en', label: 'EN' },
  { value: 'de', label: 'DE' },
  { value: 'fr', label: 'FR' },
  { value: 'es', label: 'ES' },
  { value: 'it', label: 'IT' },
  { value: 'zh', label: '中文' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
]

/**
 * Locale of the default arguments of the label builders
 * (`formatCalculationSummary`, option lists). Russian keeps the labels of the
 * earlier releases stable, so existing tests and stored presets read unchanged.
 */
export const DEFAULT_LOCALE: Locale = 'ru'

/** Locale of an unknown or unsupported language code. */
export const FALLBACK_LOCALE: Locale = 'en'

/** Pressure unit used by the imperial (and CJK) locales. */
const PSI_LOCALES: readonly Locale[] = ['en', 'zh', 'ja', 'ko']

function isSupportedLocale(value: string): value is Locale {
  return LOCALE_OPTIONS.some((option) => option.value === value)
}

/** Narrows an unknown stored / decoded value to a `Locale`. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && isSupportedLocale(value)
}

/**
 * Resolves a Telegram / browser language code onto a UI language.
 *
 * Only the lowercase prefix matters: `'ru-RU'`, `'ru'` and `'RU'` all resolve to
 * `'ru'`, while `'zh-hans'` / `'zh-CN'` resolve to `'zh'` and `'en-US'` to
 * `'en'`. Anything unknown (including `undefined`) falls back to `'en'`.
 */
export function resolveLocale(code?: string | null): Locale {
  if (typeof code !== 'string') {
    return FALLBACK_LOCALE
  }
  const prefix = code.trim().toLowerCase().split(/[-_]/)[0] ?? ''
  return isSupportedLocale(prefix) ? prefix : FALLBACK_LOCALE
}

/**
 * Default pressure unit of a language.
 *
 * Metric cycling markets (Russia, Germany, France, Spain, Italy) read the gauge
 * in bar, while the English-speaking and Asian markets (China, Japan, Korea)
 * use psi.
 */
export function getDefaultPressureUnitForLocale(locale: Locale): PressureUnit {
  return PSI_LOCALES.includes(locale) ? 'psi' : 'bar'
}

/**
 * Every user-visible string of the app.
 *
 * Plain strings are labels; functions are templates that interpolate numbers,
 * already-formatted pressures or option labels, so each language can place them
 * in its own word order. `Record<...>` members are keyed by the domain union, so
 * a new discipline / surface / rim option must be translated everywhere.
 */
export interface TranslationDict {
  // App shell
  readonly appTitle: string
  readonly appSubtitle: string
  readonly languageLabel: string
  readonly myBikes: string
  readonly savedBikeLabel: string
  readonly newCalculation: string
  readonly saveNew: string
  readonly reset: string
  readonly unsavedChanges: string
  readonly update: string
  readonly rename: string
  readonly delete: string
  readonly deleteConfirm: (name: string) => string
  readonly bikeNamePrompt: string
  readonly defaultBikeName: string
  readonly suggestedBikeName: (index: number) => string
  readonly feedbackLink: string

  // Mass card
  readonly massTitle: string
  readonly riderLabel: string
  readonly bikeLabel: string
  readonly gearLabel: string
  readonly kgUnit: string

  // Form
  readonly tireSection: string
  readonly tireWidth: string
  readonly tubeTypeLabel: string
  readonly tireSetupLabel: string
  readonly bikeConditions: string
  readonly bikeTypeLabel: string
  readonly wheelDiameterLabel: string
  readonly surfaceLabel: string
  readonly proTitle: string
  readonly ridePriorityLabel: string
  readonly ridePriorityHint: string
  readonly inflationTempLabel: string
  readonly ridingTempLabel: string
  readonly rimInflationLabel: string
  readonly rimInflationOnHint: string
  readonly rimInflationOffHint: string
  readonly sameSetupLabel: string
  readonly sameSetupOnHint: string
  readonly sameSetupOffHint: string
  readonly mtbFrameLabel: string
  readonly mtbFrameHint: string
  readonly modeAriaLabel: string
  readonly tireWidthUnitAriaLabel: string
  readonly decreaseAria: (label: string) => string
  readonly increaseAria: (label: string) => string

  // Wheel card
  readonly frontWheelTitle: string
  readonly rearWheelTitle: string
  readonly bothWheelsTitle: string
  readonly frontBadge: string
  readonly rearBadge: string
  readonly bothBadge: string
  readonly rimInnerWidthLabel: string
  readonly rimTypeLabel: string
  readonly rimMaterialLabel: string
  readonly casingLabel: string
  readonly copyFromFront: string
  readonly hooklessHint: string

  // Cargo cards and the presets bar
  readonly luggageTitle: string
  readonly quickPresetsAriaLabel: string
  readonly presetRoad: string
  readonly presetGravel: string
  readonly presetMtb: string

  // Result card
  readonly recommendedPressure: string
  readonly pressureUnitAriaLabel: string
  readonly frontLabel: string
  readonly rearLabel: string
  readonly axleSplitAria: (frontPercent: number, rearPercent: number) => string
  readonly crossSectionEstimate: string
  readonly crossSectionMeasured: string
  readonly crossSectionAria: (title: string, nominal: string, effective: string) => string
  readonly hooklessBadgeTitle: string
  readonly hooklessBadgeText: string
  readonly widthCeilingBadgeTitle: string
  readonly widthCeilingNoLimit: string
  readonly widthCeilingMax: (bar: string) => string
  readonly temperatureBadgeTitle: string
  readonly temperaturePressures: (front: string, rear: string) => string
  readonly temperatureHint: (
    inflationC: string,
    ridingC: string,
    pressures: string,
    rises: boolean,
  ) => string
  readonly comfortNote: (watts: number) => string
  readonly copyIdle: string
  readonly copyCopied: string
  readonly copyFailed: string

  // Telegram Stars support block
  readonly starsTitle: string
  readonly starsSubtitle: string
  readonly starsCustomOpen: string
  readonly starsCustomClose: string
  readonly starsCustomAria: (min: number, max: number) => string
  readonly starsCustomPlaceholder: string
  readonly starsSend: string
  readonly starsInvalid: (min: number, max: number) => string
  readonly starsPaid: string
  readonly starsCancelled: string
  readonly starsPending: string
  readonly starsFailed: string
  readonly starsError: string
  readonly starsNotConfigured: string
  readonly starsOutsideTelegram: string
  readonly starsUnsupportedClient: string

  // Option labels (one record per domain union)
  readonly bikeTypes: Record<BikeType, string>
  readonly bikeTypeGroups: Record<BikeTypeGroupId, string>
  readonly surfaces: Record<SurfaceType, string>
  readonly tubeTypes: Record<TubeType, string>
  readonly wheelDiameters: Record<WheelDiameter, string>
  readonly luggage: Record<LuggageDistribution, string>
  readonly luggageShort: Record<LuggageDistribution, string>
  readonly mtbSuspension: Record<MtbSuspension, string>
  readonly rimTypes: Record<RimType, string>
  readonly rimMaterials: Record<RimMaterial, string>
  readonly casings: Record<CasingType, string>
  readonly ridePriorities: Record<RidePriority, string>
  readonly ridePrioritiesShort: Record<RidePriority, string>
  readonly calculatorModes: Record<CalculatorMode, string>
  readonly tireWidthUnits: Record<TireWidthUnit, string>

  // Shareable digest (`@/core/shareSummary`)
  readonly mmUnit: string
  readonly shareHeader: (emoji: string, bike: string, surface: string) => string
  readonly shareWeight: (rider: string, bike: string, gear: string | null) => string
  readonly shareTires: (details: string) => string
  readonly shareTiresSplit: (front: string, rear: string) => string
  readonly sharePressure: (front: string, rear: string) => string
  readonly shareRimWidth: (mm: string) => string
  readonly shareFrame: (label: string, hardtail: boolean) => string
  readonly shareLuggage: (label: string) => string
  readonly shareTemperature: (
    inflationC: string,
    ridingC: string,
    front: string,
    rear: string,
  ) => string
  readonly shareComfort: (watts: number) => string
  readonly shareSpeed: string
  readonly shareRims: (material: string) => string
  readonly shareHookless: string
  readonly shareWidthCeiling: (bar: string) => string
  readonly shareSignature: string

  // Thermal safety warnings (`@/core/thermalAlerts`)
  readonly thermalCold: (inflationC: string, ridingC: string, pressures: string) => string
  readonly thermalColdCapped: (limit: string) => string
  readonly thermalRoom: (inflationC: string, pressures: string, limit: string) => string
  readonly thermalHot: (inflationC: string, ridingC: string, pressures: string) => string
  readonly thermalOverLimit: (limit: string) => string
}

/** Dictionary of one language: the single source of truth for every UI string. */
export const TRANSLATIONS: Record<Locale, TranslationDict> = {
  ru: {
    appTitle: 'Давление в покрышках',
    appSubtitle: 'Расчёт по весу и покрышке — точная настройка в Pro',
    languageLabel: 'Язык интерфейса',
    myBikes: 'Мои байки',
    savedBikeLabel: 'Сохранённый байк',
    newCalculation: 'Новый / Текущий расчет',
    saveNew: 'Сохранить новый',
    reset: 'Сброс',
    unsavedChanges: 'Есть несохранённые изменения',
    update: 'Обновить',
    rename: 'Переименовать',
    delete: 'Удалить',
    deleteConfirm: (name) => `Удалить байк «${name}»?`,
    bikeNamePrompt: 'Название байка',
    defaultBikeName: 'Мой байк',
    suggestedBikeName: (index) => `Байк ${index}`,
    feedbackLink: 'Нашли баг или есть идея? Написать в бот',

    massTitle: 'Масса системы',
    riderLabel: 'Райдер',
    bikeLabel: 'Велосипед',
    gearLabel: 'Снаряжение',
    kgUnit: 'кг',

    tireSection: 'Покрышка',
    tireWidth: 'Ширина покрышки',
    tubeTypeLabel: 'Тип камеры',
    tireSetupLabel: 'Сетап',
    bikeConditions: 'Велосипед и условия',
    bikeTypeLabel: 'Тип велосипеда',
    wheelDiameterLabel: 'Диаметр колеса',
    surfaceLabel: 'Покрытие',
    proTitle: 'Pro-настройки',
    ridePriorityLabel: 'Приоритет катания',
    ridePriorityHint:
      'Комфорт −7% давления (мягче и цепче) · Баланс — базовый расчёт · Скорость +7% (жёстче и быстрее катит)',
    inflationTempLabel: 'Накачка',
    ridingTempLabel: 'На улице',
    rimInflationLabel: 'Учитывать раздутие от обода',
    rimInflationOnHint: 'Ширина на ободе = номинал + поправка на внутр. ширину обода',
    rimInflationOffHint: 'Используется фактический замер ширины — поправка на обод отключена',
    sameSetupLabel: 'Одинаковые настройки для обоих колёс',
    sameSetupOnHint: 'Ширина, обод и каркас применяются сразу к обоим колёсам',
    sameSetupOffHint: 'Переднее и заднее колесо настраиваются отдельно',
    mtbFrameLabel: 'Тип рамы МТБ',
    mtbFrameHint:
      'Хардтейл — жёсткий задний треугольник и более передняя посадка · Двухподвес — амортизатор гасит удары',
    modeAriaLabel: 'Режим расчёта',
    tireWidthUnitAriaLabel: 'Единица ширины покрышки',
    decreaseAria: (label) => `Уменьшить: ${label}`,
    increaseAria: (label) => `Увеличить: ${label}`,

    frontWheelTitle: 'Переднее колесо',
    rearWheelTitle: 'Заднее колесо',
    bothWheelsTitle: 'Переднее и заднее колесо',
    frontBadge: 'П',
    rearBadge: 'З',
    bothBadge: 'П + З',
    rimInnerWidthLabel: 'Внутр. ширина обода',
    rimTypeLabel: 'Тип обода',
    rimMaterialLabel: 'Материал обода',
    casingLabel: 'Каркас (TPI)',
    copyFromFront: 'Скопировать с переднего',
    hooklessHint: 'Прямые стенки обода — строгий лимит давления до 5.0 BAR (72.5 PSI)',

    luggageTitle: 'Распределение груза',
    quickPresetsAriaLabel: 'Быстрые пресеты',
    presetRoad: 'Шоссе 28',
    presetGravel: 'Грэвел 40',
    presetMtb: 'МТБ 2.25"',

    recommendedPressure: 'Рекомендуемое давление',
    pressureUnitAriaLabel: 'Единица давления',
    frontLabel: 'Перед',
    rearLabel: 'Зад',
    axleSplitAria: (frontPercent, rearPercent) =>
      `Распределение нагрузки: перед ${frontPercent}%, зад ${rearPercent}%`,
    crossSectionEstimate: 'Пунктир — номинал покрышки, заливка — фактическая ширина на ободе',
    crossSectionMeasured:
      'Используется фактический замер ширины — раздутие от обода не учитывается',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: номинал ${nominal}, на ободе ${effective}`,
    hooklessBadgeTitle: 'Сработало ограничение безопасности ETRTO',
    hooklessBadgeText: 'Для ободов Hookless максимальное давление ограничено 5.0 bar (72.5 psi).',
    widthCeilingBadgeTitle: 'Сработал предел давления для этой ширины покрышки',
    widthCeilingNoLimit: 'Давление снижено до безопасного предела для этой ширины покрышки.',
    widthCeilingMax: (bar) =>
      `Для этой ширины покрышки максимум ${bar} bar — давление снижено до безопасного предела.`,
    temperatureBadgeTitle: 'Поправка на температуру',
    temperaturePressures: (front, rear) => `: перед ${front} · зад ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `Накачать в помещении (${inflationC} °C)${pressures} ` +
      `(на улице при ${ridingC} °C давление ${rises ? 'поднимется' : 'опустится'} до целевого).`,
    comfortNote: (watts) =>
      'Режим комфорта: давление снижено на 7 % для лучшего зацепа и гашения вибраций ' +
      `(ориентировочно +${watts} Вт к сопротивлению качению).`,
    copyIdle: 'Скопировать для чата',
    copyCopied: 'Скопировано ✓',
    copyFailed: 'Не удалось скопировать',

    starsTitle: 'Поддержать развитие калькулятора',
    starsSubtitle: 'Разово, без подписки — столько звёзд, сколько не жалко.',
    starsCustomOpen: 'Своё количество',
    starsCustomClose: 'Скрыть своё количество',
    starsCustomAria: (min, max) => `Своё количество звёзд, от ${min} до ${max}`,
    starsCustomPlaceholder: '20, 32 или 700',
    starsSend: 'Отправить',
    starsInvalid: (min, max) => `Введите целое число от ${min} до ${max}`,
    starsPaid: 'Спасибо за поддержку проекта!',
    starsCancelled: 'Оплата отменена — звёзды не списаны.',
    starsPending: 'Платёж обрабатывается — окно оплаты ещё открыто.',
    starsFailed: 'Оплата не прошла. Попробуйте ещё раз.',
    starsError: 'Сервис оплаты временно недоступен. Попробуйте позже.',
    starsNotConfigured: 'Оплата звёздами скоро заработает — спасибо за интерес!',
    starsOutsideTelegram: 'Откройте мини-приложение в Telegram, чтобы отправить звёзды.',
    starsUnsupportedClient: 'Обновите Telegram, чтобы поддержать проект звёздами.',

    bikeTypes: {
      road: 'Шоссе',
      tt: 'Разделка (TT)',
      track: 'Трек',
      gravel: 'Грэвел',
      cyclocross: 'Циклокросс',
      mtb_xc: 'МТБ Кросс-кантри',
      mtb_trail: 'МТБ (Трейл)',
      mtb_enduro: 'МТБ Эндуро',
      mtb_dh: 'МТБ Даунхилл',
      bmx_race: 'BMX Гонки',
      bmx_park: 'BMX Парк / Стрит',
      dirt: 'Дёрт / Слоупстайл',
      fat: 'Фэтбайк',
      folding: 'Складной',
      city: 'Городской / Минивело / Складной',
      touring: 'Туринг',
      cargo: 'Каргобайк',
    },
    bikeTypeGroups: {
      road_track: 'Шоссе и трек',
      gravel_cross: 'Грэвел и кросс',
      mtb: 'МТБ',
      extreme: 'Экстрим и трюковые',
      other: 'Прочие',
    },
    surfaces: {
      dry_asphalt: 'Сухой асфальт',
      wet_asphalt: 'Мокрый асфальт',
      cobbles: 'Брусчатка / Плитка',
      gravel_light: 'Лёгкий гравий / Грунт',
      gravel_rough: 'Грубый гравий',
      mtb_trail: 'МТБ трейл / Корни',
      mud_snow_sand: 'Грязь / Снег / Песок',
    },
    tubeTypes: {
      tubes: 'Камеры',
      tubeless: 'Бескамерно',
      tubeless_insert: 'Бескамерка + вставка',
      tubular: 'Шоссейные трубки',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 мм)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 мм)',
      '20': '20" (406 мм)',
      '16': '16" (349 мм)',
    },
    luggage: {
      bikepacking: 'Байкпакинг (внутрирамка / руль / подседел)',
      rear_rack: 'Задний багажник / баулы',
      full_touring: 'Передний + задний багажники',
      front_cargo: 'Передний груз / корзина / Cargo',
    },
    luggageShort: {
      bikepacking: 'Байкпакинг',
      rear_rack: 'Задний багажник',
      full_touring: 'Спереди и сзади',
      front_cargo: 'Передний груз',
    },
    mtbSuspension: {
      hardtail: 'Хардтейл',
      full_suspension: 'Двухподвес',
    },
    rimTypes: {
      hooked: 'С зацепом (Hooked)',
      hookless: 'Без зацепа (Hookless)',
    },
    rimMaterials: {
      alloy: 'Алюминий',
      carbon: 'Карбон',
    },
    casings: {
      race: 'Гоночный / Эластичный (120+ TPI)',
      standard: 'Стандартный (60–120 TPI)',
      reinforced: 'Усиленный / Антипробойный (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'Комфорт (Мягкость и зацеп)',
      balance: 'Баланс (Оптимальное давление)',
      speed: 'Скорость (Макс. накат)',
    },
    ridePrioritiesShort: {
      comfort: 'Комфорт',
      balance: 'Баланс',
      speed: 'Скорость',
    },
    calculatorModes: {
      basic: 'Базовый',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'мм',
      in: 'дюймы',
    },

    mmUnit: 'мм',
    shareHeader: (emoji, bike, surface) => `${emoji} Расчёт давления: ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ Вес: ${rider} кг + ${bike} кг вел`
        : `⚖️ Вес: ${rider} кг + ${bike} кг вел + ${gear} кг груз`,
    shareTires: (details) => `🛞 Покрышки: ${details}`,
    shareTiresSplit: (front, rear) => `🛞 Перед: ${front} · Зад: ${rear}`,
    sharePressure: (front, rear) => `🎯 Давление: Перед ${front} · Зад ${rear}`,
    shareRimWidth: (mm) => `обод ${mm} мм`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 Рама: ${label} (+5% к заднему колесу)` : `🔧 Рама: ${label}`,
    shareLuggage: (label) => `🧳 Груз: ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 Накачка при ${inflationC}°C: Перед ${front} bar · Зад ${rear} bar (для ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ Приоритет: Комфорт (−7% давления, ~+${watts} Вт)`,
    shareSpeed: '⚡ Приоритет: Скорость (+7% давления)',
    shareRims: (material) => `🪶 Обода: ${material} (−3.5% давления)`,
    shareHookless: '⚠️ Учтён лимит ETRTO Hookless (макс. 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ Предел для ширины покрышки: макс. ${bar} bar`,
    shareSignature: 'Посчитано в @BikeTPCbot',

    thermalCold: (inflationC, ridingC, pressures) =>
      `Накачка в тепле (${inflationC}) → на морозе (${ridingC}) давление упадёт до ${pressures}`,
    thermalColdCapped: (limit) =>
      `Накачка в помещении упирается в лимит обода ${limit} — ` +
      'на улице давление будет ниже целевого',
    thermalRoom: (inflationC, pressures, limit) =>
      `При заносе с холода в тепло (${inflationC}) давление вырастет до ${pressures} — ` +
      `выше лимита обода ${limit}, стравите воздух`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `Накачка в прохладе (${inflationC}) → на жаре (${ridingC}) давление вырастет до ${pressures}`,
    thermalOverLimit: (limit) => ` — выше лимита обода ${limit}, стравите воздух`,
  },
  en: {
    appTitle: 'Tire pressure',
    appSubtitle: 'Calculated from weight and tire — fine tuning in Pro',
    languageLabel: 'Interface language',
    myBikes: 'My bikes',
    savedBikeLabel: 'Saved bike',
    newCalculation: 'New / Current setup',
    saveNew: 'Save new',
    reset: 'Reset',
    unsavedChanges: 'Unsaved changes',
    update: 'Update',
    rename: 'Rename',
    delete: 'Delete',
    deleteConfirm: (name) => `Delete the bike “${name}”?`,
    bikeNamePrompt: 'Bike name',
    defaultBikeName: 'My bike',
    suggestedBikeName: (index) => `Bike ${index}`,
    feedbackLink: 'Found a bug or have an idea? Message the bot',

    massTitle: 'System weight',
    riderLabel: 'Rider',
    bikeLabel: 'Bike',
    gearLabel: 'Luggage',
    kgUnit: 'kg',

    tireSection: 'Tire',
    tireWidth: 'Tire width',
    tubeTypeLabel: 'Tube type',
    tireSetupLabel: 'Setup',
    bikeConditions: 'Bike & conditions',
    bikeTypeLabel: 'Bike type',
    wheelDiameterLabel: 'Wheel size',
    surfaceLabel: 'Surface',
    proTitle: 'Pro settings',
    ridePriorityLabel: 'Ride priority',
    ridePriorityHint:
      'Comfort −7% pressure (softer, more grip) · Balance — the calibrated baseline · Speed +7% (firmer, rolls faster)',
    inflationTempLabel: 'Inflation',
    ridingTempLabel: 'Outside',
    rimInflationLabel: 'Estimate rim ballooning',
    rimInflationOnHint: 'Width on the rim = nominal + inner rim width correction',
    rimInflationOffHint: 'The measured width is used — the rim correction is off',
    sameSetupLabel: 'Same setup for both wheels',
    sameSetupOnHint: 'Width, rim and casing apply to both wheels at once',
    sameSetupOffHint: 'Front and rear wheels are configured separately',
    mtbFrameLabel: 'MTB frame type',
    mtbFrameHint:
      'Hardtail — stiff rear triangle, slightly forward position · Full suspension — the shock absorbs the hits',
    modeAriaLabel: 'Calculation mode',
    tireWidthUnitAriaLabel: 'Tire width unit',
    decreaseAria: (label) => `Decrease: ${label}`,
    increaseAria: (label) => `Increase: ${label}`,

    frontWheelTitle: 'Front wheel',
    rearWheelTitle: 'Rear wheel',
    bothWheelsTitle: 'Front and rear wheel',
    frontBadge: 'F',
    rearBadge: 'R',
    bothBadge: 'F + R',
    rimInnerWidthLabel: 'Inner rim width',
    rimTypeLabel: 'Rim type',
    rimMaterialLabel: 'Rim material',
    casingLabel: 'Casing (TPI)',
    copyFromFront: 'Copy from front',
    hooklessHint: 'Straight rim walls — a hard pressure limit of 5.0 BAR (72.5 PSI)',

    luggageTitle: 'Luggage position',
    quickPresetsAriaLabel: 'Quick presets',
    presetRoad: 'Road 28',
    presetGravel: 'Gravel 40',
    presetMtb: 'MTB 2.25"',

    recommendedPressure: 'Recommended pressure',
    pressureUnitAriaLabel: 'Pressure unit',
    frontLabel: 'Front',
    rearLabel: 'Rear',
    axleSplitAria: (frontPercent, rearPercent) =>
      `Load split: front ${frontPercent}%, rear ${rearPercent}%`,
    crossSectionEstimate: 'Dashed — nominal tire width, filled — the actual width on the rim',
    crossSectionMeasured: 'The measured width is used — rim ballooning is ignored',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: nominal ${nominal}, on the rim ${effective}`,
    hooklessBadgeTitle: 'ETRTO safety limit applied',
    hooklessBadgeText: 'Hookless rims are limited to a maximum of 5.0 bar (72.5 psi).',
    widthCeilingBadgeTitle: 'Pressure ceiling of this tire width applied',
    widthCeilingNoLimit: 'The pressure was reduced to the safe limit of this tire width.',
    widthCeilingMax: (bar) =>
      `This tire width allows ${bar} bar at most — the pressure was reduced to the safe limit.`,
    temperatureBadgeTitle: 'Temperature correction',
    temperaturePressures: (front, rear) => `: front ${front} · rear ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `Inflate indoors (${inflationC} °C)${pressures} ` +
      `(outside at ${ridingC} °C the pressure will ${rises ? 'rise' : 'drop'} to the target).`,
    comfortNote: (watts) =>
      'Comfort mode: pressure reduced by 7 % for more grip and vibration damping ' +
      `(about +${watts} W of rolling resistance).`,
    copyIdle: 'Copy for chat',
    copyCopied: 'Copied ✓',
    copyFailed: 'Copy failed',

    starsTitle: 'Support the calculator',
    starsSubtitle: 'One-off, no subscription — as many stars as you feel like.',
    starsCustomOpen: 'Custom amount',
    starsCustomClose: 'Hide custom amount',
    starsCustomAria: (min, max) => `Custom star amount, from ${min} to ${max}`,
    starsCustomPlaceholder: '20, 32 or 700',
    starsSend: 'Send',
    starsInvalid: (min, max) => `Enter a whole number from ${min} to ${max}`,
    starsPaid: 'Thank you for supporting the project!',
    starsCancelled: 'Payment cancelled — no stars were charged.',
    starsPending: 'Payment is processing — the payment window is still open.',
    starsFailed: 'The payment failed. Please try again.',
    starsError: 'The payment service is temporarily unavailable. Please try later.',
    starsNotConfigured: 'Star donations will be available soon — thanks for your interest!',
    starsOutsideTelegram: 'Open the mini app in Telegram to send stars.',
    starsUnsupportedClient: 'Update Telegram to support the project with stars.',

    bikeTypes: {
      road: 'Road',
      tt: 'Time trial (TT)',
      track: 'Track',
      gravel: 'Gravel',
      cyclocross: 'Cyclocross',
      mtb_xc: 'MTB cross-country',
      mtb_trail: 'MTB trail',
      mtb_enduro: 'MTB enduro',
      mtb_dh: 'MTB downhill',
      bmx_race: 'BMX race',
      bmx_park: 'BMX park / street',
      dirt: 'Dirt / slopestyle',
      fat: 'Fat bike',
      folding: 'Folding',
      city: 'City / Minivelo / Folding',
      touring: 'Touring',
      cargo: 'Cargo bike',
    },
    bikeTypeGroups: {
      road_track: 'Road & track',
      gravel_cross: 'Gravel & cross',
      mtb: 'MTB',
      extreme: 'Extreme & trick',
      other: 'Other',
    },
    surfaces: {
      dry_asphalt: 'Dry tarmac',
      wet_asphalt: 'Wet tarmac',
      cobbles: 'Cobbles / paving',
      gravel_light: 'Light gravel / dirt',
      gravel_rough: 'Coarse gravel',
      mtb_trail: 'MTB trail / roots',
      mud_snow_sand: 'Mud / snow / sand',
    },
    tubeTypes: {
      tubes: 'Inner tubes',
      tubeless: 'Tubeless',
      tubeless_insert: 'Tubeless + insert',
      tubular: 'Tubulars',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: 'Bikepacking (frame bag / bars / seatpost)',
      rear_rack: 'Rear rack / panniers',
      full_touring: 'Front + rear racks',
      front_cargo: 'Front load / basket / cargo',
    },
    luggageShort: {
      bikepacking: 'Bikepacking',
      rear_rack: 'Rear rack',
      full_touring: 'Front & rear',
      front_cargo: 'Front cargo',
    },
    mtbSuspension: {
      hardtail: 'Hardtail',
      full_suspension: 'Full suspension',
    },
    rimTypes: {
      hooked: 'Hooked',
      hookless: 'Hookless',
    },
    rimMaterials: {
      alloy: 'Alloy',
      carbon: 'Carbon',
    },
    casings: {
      race: 'Race / supple (120+ TPI)',
      standard: 'Standard (60–120 TPI)',
      reinforced: 'Reinforced / puncture-resistant (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'Comfort (softness & grip)',
      balance: 'Balance (optimal pressure)',
      speed: 'Speed (max rolling)',
    },
    ridePrioritiesShort: {
      comfort: 'Comfort',
      balance: 'Balance',
      speed: 'Speed',
    },
    calculatorModes: {
      basic: 'Basic',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: 'inches',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} Tire pressure: ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ Weight: ${rider} kg + ${bike} kg bike`
        : `⚖️ Weight: ${rider} kg + ${bike} kg bike + ${gear} kg luggage`,
    shareTires: (details) => `🛞 Tires: ${details}`,
    shareTiresSplit: (front, rear) => `🛞 Front: ${front} · Rear: ${rear}`,
    sharePressure: (front, rear) => `🎯 Pressure: Front ${front} · Rear ${rear}`,
    shareRimWidth: (mm) => `rim ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 Frame: ${label} (+5% to the rear wheel)` : `🔧 Frame: ${label}`,
    shareLuggage: (label) => `🧳 Luggage: ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 Inflate at ${inflationC}°C: Front ${front} bar · Rear ${rear} bar (for ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ Priority: Comfort (−7% pressure, ~+${watts} W)`,
    shareSpeed: '⚡ Priority: Speed (+7% pressure)',
    shareRims: (material) => `🪶 Rims: ${material} (−3.5% pressure)`,
    shareHookless: '⚠️ ETRTO hookless limit applied (max 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ Limit for this tire width: max ${bar} bar`,
    shareSignature: 'Calculated with @BikeTPCbot',

    thermalCold: (inflationC, ridingC, pressures) =>
      `Inflated warm (${inflationC}) → in the cold (${ridingC}) the pressure drops to ${pressures}`,
    thermalColdCapped: (limit) =>
      `Indoor inflation hits the rim limit ${limit} — ` +
      'outside the pressure will be below the target',
    thermalRoom: (inflationC, pressures, limit) =>
      `Brought from the cold into the warm (${inflationC}) the pressure rises to ${pressures} — ` +
      `above the rim limit ${limit}, let some air out`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `Inflated cool (${inflationC}) → in the heat (${ridingC}) the pressure rises to ${pressures}`,
    thermalOverLimit: (limit) => ` — above the rim limit ${limit}, let some air out`,
  },
  de: {
    appTitle: 'Reifendruck',
    appSubtitle: 'Berechnet aus Gewicht und Reifen — Feinabstimmung im Pro-Modus',
    languageLabel: 'Sprache',
    myBikes: 'Meine Räder',
    savedBikeLabel: 'Gespeichertes Rad',
    newCalculation: 'Neu / Aktuelle Berechnung',
    saveNew: 'Neu speichern',
    reset: 'Zurücksetzen',
    unsavedChanges: 'Nicht gespeicherte Änderungen',
    update: 'Aktualisieren',
    rename: 'Umbenennen',
    delete: 'Löschen',
    deleteConfirm: (name) => `Rad „${name}“ löschen?`,
    bikeNamePrompt: 'Name des Rads',
    defaultBikeName: 'Mein Rad',
    suggestedBikeName: (index) => `Rad ${index}`,
    feedbackLink: 'Fehler gefunden oder eine Idee? Schreib dem Bot',

    massTitle: 'Systemgewicht',
    riderLabel: 'Fahrer',
    bikeLabel: 'Rad',
    gearLabel: 'Gepäck',
    kgUnit: 'kg',

    tireSection: 'Reifen',
    tireWidth: 'Reifenbreite',
    tubeTypeLabel: 'Schlauchtyp',
    tireSetupLabel: 'Setup',
    bikeConditions: 'Rad & Bedingungen',
    bikeTypeLabel: 'Radtyp',
    wheelDiameterLabel: 'Laufradgröße',
    surfaceLabel: 'Untergrund',
    proTitle: 'Pro-Einstellungen',
    ridePriorityLabel: 'Fahrpriorität',
    ridePriorityHint:
      'Komfort −7% Druck (weicher, mehr Grip) · Balance — kalibrierte Basis · Speed +7% (härter, rollt schneller)',
    inflationTempLabel: 'Aufpumpen',
    ridingTempLabel: 'Draußen',
    rimInflationLabel: 'Felgenaufweitung schätzen',
    rimInflationOnHint: 'Breite auf der Felge = Nennbreite + Korrektur der Innenmaulweite',
    rimInflationOffHint: 'Die gemessene Breite wird verwendet — die Felgenkorrektur ist aus',
    sameSetupLabel: 'Gleiches Setup für beide Räder',
    sameSetupOnHint: 'Breite, Felge und Karkasse gelten sofort für beide Räder',
    sameSetupOffHint: 'Vorder- und Hinterrad werden getrennt eingestellt',
    mtbFrameLabel: 'MTB-Rahmentyp',
    mtbFrameHint:
      'Hardtail — steifes Hinterdreieck, etwas weiter vorn · Fully — der Dämpfer schluckt die Schläge',
    modeAriaLabel: 'Berechnungsmodus',
    tireWidthUnitAriaLabel: 'Einheit der Reifenbreite',
    decreaseAria: (label) => `Verringern: ${label}`,
    increaseAria: (label) => `Erhöhen: ${label}`,

    frontWheelTitle: 'Vorderrad',
    rearWheelTitle: 'Hinterrad',
    bothWheelsTitle: 'Vorder- und Hinterrad',
    frontBadge: 'V',
    rearBadge: 'H',
    bothBadge: 'V + H',
    rimInnerWidthLabel: 'Innenmaulweite',
    rimTypeLabel: 'Felgentyp',
    rimMaterialLabel: 'Felgenmaterial',
    casingLabel: 'Karkasse (TPI)',
    copyFromFront: 'Vom Vorderrad übernehmen',
    hooklessHint: 'Gerade Felgenflanken — harte Druckgrenze von 5.0 BAR (72.5 PSI)',

    luggageTitle: 'Gepäckverteilung',
    quickPresetsAriaLabel: 'Schnellvorlagen',
    presetRoad: 'Rennrad 28',
    presetGravel: 'Gravel 40',
    presetMtb: 'MTB 2.25"',

    recommendedPressure: 'Empfohlener Druck',
    pressureUnitAriaLabel: 'Druckeinheit',
    frontLabel: 'Vorn',
    rearLabel: 'Hinten',
    axleSplitAria: (frontPercent, rearPercent) =>
      `Lastverteilung: vorn ${frontPercent}%, hinten ${rearPercent}%`,
    crossSectionEstimate: 'Gestrichelt — Nennbreite, gefüllt — tatsächliche Breite auf der Felge',
    crossSectionMeasured:
      'Die gemessene Breite wird verwendet — Felgenaufweitung bleibt unberücksichtigt',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: Nennbreite ${nominal}, auf der Felge ${effective}`,
    hooklessBadgeTitle: 'ETRTO-Sicherheitsgrenze aktiv',
    hooklessBadgeText: 'Für Hookless-Felgen ist der Druck auf maximal 5.0 bar (72.5 psi) begrenzt.',
    widthCeilingBadgeTitle: 'Druckgrenze dieser Reifenbreite aktiv',
    widthCeilingNoLimit: 'Der Druck wurde auf die sichere Grenze dieser Reifenbreite reduziert.',
    widthCeilingMax: (bar) =>
      `Diese Reifenbreite erlaubt maximal ${bar} bar — der Druck wurde auf die sichere Grenze reduziert.`,
    temperatureBadgeTitle: 'Temperaturkorrektur',
    temperaturePressures: (front, rear) => `: vorn ${front} · hinten ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `Drinnen aufpumpen (${inflationC} °C)${pressures} ` +
      `(draußen bei ${ridingC} °C ${rises ? 'steigt' : 'sinkt'} der Druck auf den Zielwert).`,
    comfortNote: (watts) =>
      'Komfortmodus: Druck um 7 % reduziert für mehr Grip und Dämpfung ' +
      `(etwa +${watts} W Rollwiderstand).`,
    copyIdle: 'Für den Chat kopieren',
    copyCopied: 'Kopiert ✓',
    copyFailed: 'Kopieren fehlgeschlagen',

    starsTitle: 'Unterstütze den Rechner',
    starsSubtitle: 'Einmalig, kein Abo — so viele Sterne, wie du magst.',
    starsCustomOpen: 'Eigene Anzahl',
    starsCustomClose: 'Eigene Anzahl ausblenden',
    starsCustomAria: (min, max) => `Eigene Sternanzahl, von ${min} bis ${max}`,
    starsCustomPlaceholder: '20, 32 oder 700',
    starsSend: 'Senden',
    starsInvalid: (min, max) => `Gib eine ganze Zahl von ${min} bis ${max} ein`,
    starsPaid: 'Danke für deine Unterstützung!',
    starsCancelled: 'Zahlung abgebrochen — es wurden keine Sterne abgebucht.',
    starsPending: 'Die Zahlung wird verarbeitet — das Zahlungsfenster ist noch offen.',
    starsFailed: 'Die Zahlung ist fehlgeschlagen. Bitte versuche es erneut.',
    starsError:
      'Der Zahlungsdienst ist vorübergehend nicht verfügbar. Bitte später erneut versuchen.',
    starsNotConfigured: 'Sterne-Spenden sind bald verfügbar — danke für dein Interesse!',
    starsOutsideTelegram: 'Öffne die Mini-App in Telegram, um Sterne zu senden.',
    starsUnsupportedClient:
      'Aktualisiere Telegram, um das Projekt mit Sternen zu unterstützen.',

    bikeTypes: {
      road: 'Rennrad',
      tt: 'Zeitfahren (TT)',
      track: 'Bahn',
      gravel: 'Gravel',
      cyclocross: 'Cyclocross',
      mtb_xc: 'MTB Cross-Country',
      mtb_trail: 'MTB Trail',
      mtb_enduro: 'MTB Enduro',
      mtb_dh: 'MTB Downhill',
      bmx_race: 'BMX Rennen',
      bmx_park: 'BMX Park / Street',
      dirt: 'Dirt / Slopestyle',
      fat: 'Fatbike',
      folding: 'Faltrad',
      city: 'City / Minivelo / Faltrad',
      touring: 'Trekking',
      cargo: 'Lastenrad',
    },
    bikeTypeGroups: {
      road_track: 'Straße & Bahn',
      gravel_cross: 'Gravel & Cross',
      mtb: 'MTB',
      extreme: 'Extrem & Tricks',
      other: 'Sonstige',
    },
    surfaces: {
      dry_asphalt: 'Trockener Asphalt',
      wet_asphalt: 'Nasser Asphalt',
      cobbles: 'Kopfsteinpflaster / Platten',
      gravel_light: 'Leichter Schotter / Erde',
      gravel_rough: 'Grober Schotter',
      mtb_trail: 'MTB-Trail / Wurzeln',
      mud_snow_sand: 'Schlamm / Schnee / Sand',
    },
    tubeTypes: {
      tubes: 'Schläuche',
      tubeless: 'Tubeless',
      tubeless_insert: 'Tubeless + Insert',
      tubular: 'Schlauchreifen',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: 'Bikepacking (Rahmentasche / Lenker / Sattelstütze)',
      rear_rack: 'Gepäckträger hinten / Packtaschen',
      full_touring: 'Gepäckträger vorn + hinten',
      front_cargo: 'Frontlast / Korb / Cargo',
    },
    luggageShort: {
      bikepacking: 'Bikepacking',
      rear_rack: 'Hinten',
      full_touring: 'Vorn & hinten',
      front_cargo: 'Frontlast',
    },
    mtbSuspension: {
      hardtail: 'Hardtail',
      full_suspension: 'Fully',
    },
    rimTypes: {
      hooked: 'Mit Haken (Hooked)',
      hookless: 'Ohne Haken (Hookless)',
    },
    rimMaterials: {
      alloy: 'Aluminium',
      carbon: 'Carbon',
    },
    casings: {
      race: 'Rennen / geschmeidig (120+ TPI)',
      standard: 'Standard (60–120 TPI)',
      reinforced: 'Verstärkt / pannensicher (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'Komfort (Weichheit & Grip)',
      balance: 'Balance (optimaler Druck)',
      speed: 'Speed (max. Leichtlauf)',
    },
    ridePrioritiesShort: {
      comfort: 'Komfort',
      balance: 'Balance',
      speed: 'Speed',
    },
    calculatorModes: {
      basic: 'Basis',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: 'Zoll',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} Reifendruck: ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ Gewicht: ${rider} kg + ${bike} kg Rad`
        : `⚖️ Gewicht: ${rider} kg + ${bike} kg Rad + ${gear} kg Gepäck`,
    shareTires: (details) => `🛞 Reifen: ${details}`,
    shareTiresSplit: (front, rear) => `🛞 Vorn: ${front} · Hinten: ${rear}`,
    sharePressure: (front, rear) => `🎯 Druck: Vorn ${front} · Hinten ${rear}`,
    shareRimWidth: (mm) => `Felge ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 Rahmen: ${label} (+5 % fürs Hinterrad)` : `🔧 Rahmen: ${label}`,
    shareLuggage: (label) => `🧳 Gepäck: ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 Aufpumpen bei ${inflationC}°C: Vorn ${front} bar · Hinten ${rear} bar (für ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ Priorität: Komfort (−7 % Druck, ~+${watts} W)`,
    shareSpeed: '⚡ Priorität: Speed (+7 % Druck)',
    shareRims: (material) => `🪶 Felgen: ${material} (−3.5 % Druck)`,
    shareHookless: '⚠️ ETRTO-Hookless-Grenze berücksichtigt (max. 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ Grenze für diese Reifenbreite: max. ${bar} bar`,
    shareSignature: 'Berechnet mit @BikeTPCbot',

    thermalCold: (inflationC, ridingC, pressures) =>
      `Aufgepumpt in der Wärme (${inflationC}) → in der Kälte (${ridingC}) fällt der Druck auf ${pressures}`,
    thermalColdCapped: (limit) =>
      `Das Aufpumpen drinnen stößt an die Felgengrenze ${limit} — ` +
      'draußen liegt der Druck unter dem Zielwert',
    thermalRoom: (inflationC, pressures, limit) =>
      `Aus der Kälte in die Wärme gebracht (${inflationC}) steigt der Druck auf ${pressures} — ` +
      `über der Felgengrenze ${limit}, lass Luft ab`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `Aufgepumpt in der Kühle (${inflationC}) → in der Hitze (${ridingC}) steigt der Druck auf ${pressures}`,
    thermalOverLimit: (limit) => ` — über der Felgengrenze ${limit}, lass Luft ab`,
  },
  fr: {
    appTitle: 'Pression des pneus',
    appSubtitle: 'Calculée d’après le poids et le pneu — réglage fin en mode Pro',
    languageLabel: 'Langue de l’interface',
    myBikes: 'Mes vélos',
    savedBikeLabel: 'Vélo enregistré',
    newCalculation: 'Nouveau / Calcul actuel',
    saveNew: 'Enregistrer',
    reset: 'Réinitialiser',
    unsavedChanges: 'Modifications non enregistrées',
    update: 'Mettre à jour',
    rename: 'Renommer',
    delete: 'Supprimer',
    deleteConfirm: (name) => `Supprimer le vélo « ${name} » ?`,
    bikeNamePrompt: 'Nom du vélo',
    defaultBikeName: 'Mon vélo',
    suggestedBikeName: (index) => `Vélo ${index}`,
    feedbackLink: 'Un bug ou une idée ? Écrivez au bot',

    massTitle: 'Masse du système',
    riderLabel: 'Cycliste',
    bikeLabel: 'Vélo',
    gearLabel: 'Bagages',
    kgUnit: 'kg',

    tireSection: 'Pneu',
    tireWidth: 'Largeur du pneu',
    tubeTypeLabel: 'Type de montage',
    tireSetupLabel: 'Montage',
    bikeConditions: 'Vélo et conditions',
    bikeTypeLabel: 'Type de vélo',
    wheelDiameterLabel: 'Taille de roue',
    surfaceLabel: 'Revêtement',
    proTitle: 'Réglages Pro',
    ridePriorityLabel: 'Priorité de conduite',
    ridePriorityHint:
      'Confort −7 % de pression (plus souple, plus d’adhérence) · Équilibre — base calibrée · Vitesse +7 % (plus ferme, meilleur rendement)',
    inflationTempLabel: 'Gonflage',
    ridingTempLabel: 'Dehors',
    rimInflationLabel: 'Estimer le gonflement sur la jante',
    rimInflationOnHint: 'Largeur sur la jante = nominale + correction de la largeur interne',
    rimInflationOffHint:
      'La largeur mesurée est utilisée — la correction de jante est désactivée',
    sameSetupLabel: 'Même montage pour les deux roues',
    sameSetupOnHint: 'Largeur, jante et carcasse s’appliquent aux deux roues',
    sameSetupOffHint: 'Les roues avant et arrière se règlent séparément',
    mtbFrameLabel: 'Type de cadre VTT',
    mtbFrameHint:
      'Semi-rigide — triangle arrière rigide, position plus avancée · Tout-suspendu — l’amortisseur absorbe les chocs',
    modeAriaLabel: 'Mode de calcul',
    tireWidthUnitAriaLabel: 'Unité de largeur du pneu',
    decreaseAria: (label) => `Diminuer : ${label}`,
    increaseAria: (label) => `Augmenter : ${label}`,

    frontWheelTitle: 'Roue avant',
    rearWheelTitle: 'Roue arrière',
    bothWheelsTitle: 'Roues avant et arrière',
    frontBadge: 'AV',
    rearBadge: 'AR',
    bothBadge: 'AV + AR',
    rimInnerWidthLabel: 'Largeur interne de jante',
    rimTypeLabel: 'Type de jante',
    rimMaterialLabel: 'Matériau de jante',
    casingLabel: 'Carcasse (TPI)',
    copyFromFront: 'Copier depuis l’avant',
    hooklessHint: 'Flancs droits — limite de pression stricte de 5.0 BAR (72.5 PSI)',

    luggageTitle: 'Répartition des bagages',
    quickPresetsAriaLabel: 'Préréglages rapides',
    presetRoad: 'Route 28',
    presetGravel: 'Gravel 40',
    presetMtb: 'VTT 2.25"',

    recommendedPressure: 'Pression recommandée',
    pressureUnitAriaLabel: 'Unité de pression',
    frontLabel: 'Avant',
    rearLabel: 'Arrière',
    axleSplitAria: (frontPercent, rearPercent) =>
      `Répartition de la charge : avant ${frontPercent} %, arrière ${rearPercent} %`,
    crossSectionEstimate:
      'Pointillés — largeur nominale, remplissage — largeur réelle sur la jante',
    crossSectionMeasured:
      'La largeur mesurée est utilisée — le gonflement sur la jante est ignoré',
    crossSectionAria: (title, nominal, effective) =>
      `${title} : nominale ${nominal}, sur la jante ${effective}`,
    hooklessBadgeTitle: 'Limite de sécurité ETRTO appliquée',
    hooklessBadgeText: 'Les jantes Hookless sont limitées à 5.0 bar (72.5 psi) maximum.',
    widthCeilingBadgeTitle: 'Plafond de pression de cette largeur appliqué',
    widthCeilingNoLimit:
      'La pression a été réduite à la limite sûre de cette largeur de pneu.',
    widthCeilingMax: (bar) =>
      `Cette largeur de pneu autorise ${bar} bar au maximum — la pression a été réduite à la limite sûre.`,
    temperatureBadgeTitle: 'Correction de température',
    temperaturePressures: (front, rear) => ` : avant ${front} · arrière ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `Gonfler à l’intérieur (${inflationC} °C)${pressures} ` +
      `(dehors à ${ridingC} °C la pression ${rises ? 'montera' : 'baissera'} jusqu’à la cible).`,
    comfortNote: (watts) =>
      'Mode confort : pression réduite de 7 % pour plus d’adhérence et d’amortissement ' +
      `(environ +${watts} W de résistance au roulement).`,
    copyIdle: 'Copier pour le chat',
    copyCopied: 'Copié ✓',
    copyFailed: 'Copie impossible',

    starsTitle: 'Soutenir le calculateur',
    starsSubtitle: 'Paiement unique, sans abonnement — autant d’étoiles que vous voulez.',
    starsCustomOpen: 'Montant libre',
    starsCustomClose: 'Masquer le montant libre',
    starsCustomAria: (min, max) => `Nombre d’étoiles libre, de ${min} à ${max}`,
    starsCustomPlaceholder: '20, 32 ou 700',
    starsSend: 'Envoyer',
    starsInvalid: (min, max) => `Saisissez un nombre entier de ${min} à ${max}`,
    starsPaid: 'Merci de soutenir le projet !',
    starsCancelled: 'Paiement annulé — aucune étoile n’a été débitée.',
    starsPending: 'Paiement en cours — la fenêtre de paiement est encore ouverte.',
    starsFailed: 'Le paiement a échoué. Réessayez.',
    starsError: 'Le service de paiement est momentanément indisponible. Réessayez plus tard.',
    starsNotConfigured: 'Les dons en étoiles arrivent bientôt — merci de votre intérêt !',
    starsOutsideTelegram:
      'Ouvrez la mini-application dans Telegram pour envoyer des étoiles.',
    starsUnsupportedClient:
      'Mettez Telegram à jour pour soutenir le projet avec des étoiles.',

    bikeTypes: {
      road: 'Route',
      tt: 'Contre-la-montre (CLM)',
      track: 'Piste',
      gravel: 'Gravel',
      cyclocross: 'Cyclocross',
      mtb_xc: 'VTT cross-country',
      mtb_trail: 'VTT trail',
      mtb_enduro: 'VTT enduro',
      mtb_dh: 'VTT descente',
      bmx_race: 'BMX course',
      bmx_park: 'BMX park / street',
      dirt: 'Dirt / slopestyle',
      fat: 'Fatbike',
      folding: 'Pliable',
      city: 'Ville / Minivelo / Pliable',
      touring: 'Randonnée',
      cargo: 'Vélo cargo',
    },
    bikeTypeGroups: {
      road_track: 'Route & piste',
      gravel_cross: 'Gravel & cross',
      mtb: 'VTT',
      extreme: 'Extrême & trial',
      other: 'Autres',
    },
    surfaces: {
      dry_asphalt: 'Bitume sec',
      wet_asphalt: 'Bitume mouillé',
      cobbles: 'Pavés / dalles',
      gravel_light: 'Gravier léger / terre',
      gravel_rough: 'Gravier grossier',
      mtb_trail: 'Trail VTT / racines',
      mud_snow_sand: 'Boue / neige / sable',
    },
    tubeTypes: {
      tubes: 'Chambres à air',
      tubeless: 'Tubeless',
      tubeless_insert: 'Tubeless + insert',
      tubular: 'Boyaux',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: 'Bikepacking (sacoche de cadre / cintre / tige de selle)',
      rear_rack: 'Porte-bagages arrière / sacoches',
      full_touring: 'Porte-bagages avant + arrière',
      front_cargo: 'Charge avant / panier / cargo',
    },
    luggageShort: {
      bikepacking: 'Bikepacking',
      rear_rack: 'Arrière',
      full_touring: 'Avant & arrière',
      front_cargo: 'Charge avant',
    },
    mtbSuspension: {
      hardtail: 'Semi-rigide',
      full_suspension: 'Tout-suspendu',
    },
    rimTypes: {
      hooked: 'Avec crochets (Hooked)',
      hookless: 'Sans crochets (Hookless)',
    },
    rimMaterials: {
      alloy: 'Aluminium',
      carbon: 'Carbone',
    },
    casings: {
      race: 'Course / souple (120+ TPI)',
      standard: 'Standard (60–120 TPI)',
      reinforced: 'Renforcée / anti-crevaison (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'Confort (souplesse et adhérence)',
      balance: 'Équilibre (pression optimale)',
      speed: 'Vitesse (rendement max)',
    },
    ridePrioritiesShort: {
      comfort: 'Confort',
      balance: 'Équilibre',
      speed: 'Vitesse',
    },
    calculatorModes: {
      basic: 'Simple',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: 'pouces',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} Pression des pneus : ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ Poids : ${rider} kg + ${bike} kg vélo`
        : `⚖️ Poids : ${rider} kg + ${bike} kg vélo + ${gear} kg bagages`,
    shareTires: (details) => `🛞 Pneus : ${details}`,
    shareTiresSplit: (front, rear) => `🛞 Avant : ${front} · Arrière : ${rear}`,
    sharePressure: (front, rear) => `🎯 Pression : Avant ${front} · Arrière ${rear}`,
    shareRimWidth: (mm) => `jante ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 Cadre : ${label} (+5 % sur la roue arrière)` : `🔧 Cadre : ${label}`,
    shareLuggage: (label) => `🧳 Bagages : ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 Gonfler à ${inflationC}°C : Avant ${front} bar · Arrière ${rear} bar (pour ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ Priorité : Confort (−7 % de pression, ~+${watts} W)`,
    shareSpeed: '⚡ Priorité : Vitesse (+7 % de pression)',
    shareRims: (material) => `🪶 Jantes : ${material} (−3.5 % de pression)`,
    shareHookless: '⚠️ Limite ETRTO Hookless prise en compte (max 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ Limite pour cette largeur : max ${bar} bar`,
    shareSignature: 'Calculé avec @BikeTPCbot',

    thermalCold: (inflationC, ridingC, pressures) =>
      `Gonflé au chaud (${inflationC}) → au froid (${ridingC}) la pression tombe à ${pressures}`,
    thermalColdCapped: (limit) =>
      `Le gonflage à l’intérieur bute sur la limite de jante ${limit} — ` +
      'dehors la pression sera sous la cible',
    thermalRoom: (inflationC, pressures, limit) =>
      `Passé du froid au chaud (${inflationC}) la pression monte à ${pressures} — ` +
      `au-delà de la limite de jante ${limit}, dégonflez un peu`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `Gonflé au frais (${inflationC}) → à la chaleur (${ridingC}) la pression monte à ${pressures}`,
    thermalOverLimit: (limit) => ` — au-delà de la limite de jante ${limit}, dégonflez un peu`,
  },
  es: {
    appTitle: 'Presión de los neumáticos',
    appSubtitle: 'Calculada por peso y neumático — ajuste fino en modo Pro',
    languageLabel: 'Idioma de la interfaz',
    myBikes: 'Mis bicis',
    savedBikeLabel: 'Bici guardada',
    newCalculation: 'Nueva / Cálculo actual',
    saveNew: 'Guardar nueva',
    reset: 'Restablecer',
    unsavedChanges: 'Cambios sin guardar',
    update: 'Actualizar',
    rename: 'Renombrar',
    delete: 'Eliminar',
    deleteConfirm: (name) => `¿Eliminar la bici «${name}»?`,
    bikeNamePrompt: 'Nombre de la bici',
    defaultBikeName: 'Mi bici',
    suggestedBikeName: (index) => `Bici ${index}`,
    feedbackLink: '¿Un fallo o una idea? Escribe al bot',

    massTitle: 'Masa del sistema',
    riderLabel: 'Ciclista',
    bikeLabel: 'Bicicleta',
    gearLabel: 'Equipaje',
    kgUnit: 'kg',

    tireSection: 'Neumático',
    tireWidth: 'Ancho del neumático',
    tubeTypeLabel: 'Tipo de montaje',
    tireSetupLabel: 'Montaje',
    bikeConditions: 'Bici y condiciones',
    bikeTypeLabel: 'Tipo de bici',
    wheelDiameterLabel: 'Tamaño de rueda',
    surfaceLabel: 'Firme',
    proTitle: 'Ajustes Pro',
    ridePriorityLabel: 'Prioridad de marcha',
    ridePriorityHint:
      'Confort −7 % de presión (más blando, más agarre) · Equilibrio — base calibrada · Velocidad +7 % (más firme, rueda más rápido)',
    inflationTempLabel: 'Inflado',
    ridingTempLabel: 'Fuera',
    rimInflationLabel: 'Estimar el ensanche de la llanta',
    rimInflationOnHint: 'Ancho en la llanta = nominal + corrección del ancho interno',
    rimInflationOffHint: 'Se usa el ancho medido — la corrección de llanta está desactivada',
    sameSetupLabel: 'Mismo montaje en ambas ruedas',
    sameSetupOnHint: 'Ancho, llanta y carcasa se aplican a las dos ruedas',
    sameSetupOffHint: 'Las ruedas delantera y trasera se ajustan por separado',
    mtbFrameLabel: 'Tipo de cuadro MTB',
    mtbFrameHint:
      'Rígida — triángulo trasero rígido, posición algo adelantada · Doble suspensión — el amortiguador absorbe los golpes',
    modeAriaLabel: 'Modo de cálculo',
    tireWidthUnitAriaLabel: 'Unidad del ancho del neumático',
    decreaseAria: (label) => `Reducir: ${label}`,
    increaseAria: (label) => `Aumentar: ${label}`,

    frontWheelTitle: 'Rueda delantera',
    rearWheelTitle: 'Rueda trasera',
    bothWheelsTitle: 'Ruedas delantera y trasera',
    frontBadge: 'DEL',
    rearBadge: 'TRA',
    bothBadge: 'DEL + TRA',
    rimInnerWidthLabel: 'Ancho interno de llanta',
    rimTypeLabel: 'Tipo de llanta',
    rimMaterialLabel: 'Material de llanta',
    casingLabel: 'Carcasa (TPI)',
    copyFromFront: 'Copiar de la delantera',
    hooklessHint: 'Paredes rectas de llanta — límite estricto de 5.0 BAR (72.5 PSI)',

    luggageTitle: 'Reparto del equipaje',
    quickPresetsAriaLabel: 'Ajustes rápidos',
    presetRoad: 'Carretera 28',
    presetGravel: 'Gravel 40',
    presetMtb: 'MTB 2.25"',

    recommendedPressure: 'Presión recomendada',
    pressureUnitAriaLabel: 'Unidad de presión',
    frontLabel: 'Delantera',
    rearLabel: 'Trasera',
    axleSplitAria: (frontPercent, rearPercent) =>
      `Reparto de carga: delantera ${frontPercent} %, trasera ${rearPercent} %`,
    crossSectionEstimate: 'Discontinua — ancho nominal, relleno — ancho real en la llanta',
    crossSectionMeasured:
      'Se usa el ancho medido — el ensanche de la llanta no se tiene en cuenta',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: nominal ${nominal}, en la llanta ${effective}`,
    hooklessBadgeTitle: 'Límite de seguridad ETRTO aplicado',
    hooklessBadgeText: 'Las llantas Hookless están limitadas a 5.0 bar (72.5 psi) como máximo.',
    widthCeilingBadgeTitle: 'Tope de presión de este ancho aplicado',
    widthCeilingNoLimit: 'La presión se redujo al límite seguro de este ancho de neumático.',
    widthCeilingMax: (bar) =>
      `Este ancho de neumático admite como máximo ${bar} bar — la presión se redujo al límite seguro.`,
    temperatureBadgeTitle: 'Corrección por temperatura',
    temperaturePressures: (front, rear) => `: delantera ${front} · trasera ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `Inflar en el interior (${inflationC} °C)${pressures} ` +
      `(fuera a ${ridingC} °C la presión ${rises ? 'subirá' : 'bajará'} hasta el objetivo).`,
    comfortNote: (watts) =>
      'Modo confort: presión reducida un 7 % para más agarre y amortiguación ' +
      `(unos +${watts} W de resistencia a la rodadura).`,
    copyIdle: 'Copiar para el chat',
    copyCopied: 'Copiado ✓',
    copyFailed: 'No se pudo copiar',

    starsTitle: 'Apoya el cálculo',
    starsSubtitle: 'Pago único, sin suscripción — tantas estrellas como quieras.',
    starsCustomOpen: 'Cantidad libre',
    starsCustomClose: 'Ocultar cantidad libre',
    starsCustomAria: (min, max) => `Cantidad de estrellas libre, de ${min} a ${max}`,
    starsCustomPlaceholder: '20, 32 o 700',
    starsSend: 'Enviar',
    starsInvalid: (min, max) => `Introduce un número entero de ${min} a ${max}`,
    starsPaid: '¡Gracias por apoyar el proyecto!',
    starsCancelled: 'Pago cancelado — no se han cobrado estrellas.',
    starsPending: 'El pago se está procesando — la ventana de pago sigue abierta.',
    starsFailed: 'El pago no se completó. Inténtalo de nuevo.',
    starsError: 'El servicio de pago no está disponible temporalmente. Inténtalo más tarde.',
    starsNotConfigured:
      'Las donaciones con estrellas llegarán pronto — ¡gracias por el interés!',
    starsOutsideTelegram: 'Abre la mini app en Telegram para enviar estrellas.',
    starsUnsupportedClient:
      'Actualiza Telegram para apoyar el proyecto con estrellas.',

    bikeTypes: {
      road: 'Carretera',
      tt: 'Contrarreloj (TT)',
      track: 'Pista',
      gravel: 'Gravel',
      cyclocross: 'Ciclocross',
      mtb_xc: 'MTB cross-country',
      mtb_trail: 'MTB trail',
      mtb_enduro: 'MTB enduro',
      mtb_dh: 'MTB descenso',
      bmx_race: 'BMX carrera',
      bmx_park: 'BMX park / street',
      dirt: 'Dirt / slopestyle',
      fat: 'Fatbike',
      folding: 'Plegable',
      city: 'Ciudad / Minivelo / Plegable',
      touring: 'Cicloturismo',
      cargo: 'Bicicleta de carga',
    },
    bikeTypeGroups: {
      road_track: 'Carretera y pista',
      gravel_cross: 'Gravel y ciclocross',
      mtb: 'MTB',
      extreme: 'Extremo y acrobacias',
      other: 'Otros',
    },
    surfaces: {
      dry_asphalt: 'Asfalto seco',
      wet_asphalt: 'Asfalto mojado',
      cobbles: 'Adoquines / losas',
      gravel_light: 'Grava ligera / tierra',
      gravel_rough: 'Grava gruesa',
      mtb_trail: 'Trail MTB / raíces',
      mud_snow_sand: 'Barro / nieve / arena',
    },
    tubeTypes: {
      tubes: 'Cámaras',
      tubeless: 'Tubeless',
      tubeless_insert: 'Tubeless + inserto',
      tubular: 'Tubulares',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: 'Bikepacking (bolsa de cuadro / manillar / tija)',
      rear_rack: 'Portabultos trasero / alforjas',
      full_touring: 'Portabultos delantero + trasero',
      front_cargo: 'Carga delantera / cesta / cargo',
    },
    luggageShort: {
      bikepacking: 'Bikepacking',
      rear_rack: 'Trasero',
      full_touring: 'Delante y detrás',
      front_cargo: 'Carga delantera',
    },
    mtbSuspension: {
      hardtail: 'Rígida',
      full_suspension: 'Doble suspensión',
    },
    rimTypes: {
      hooked: 'Con gancho (Hooked)',
      hookless: 'Sin gancho (Hookless)',
    },
    rimMaterials: {
      alloy: 'Aluminio',
      carbon: 'Carbono',
    },
    casings: {
      race: 'Carrera / flexible (120+ TPI)',
      standard: 'Estándar (60–120 TPI)',
      reinforced: 'Reforzada / antipinchazos (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'Confort (suavidad y agarre)',
      balance: 'Equilibrio (presión óptima)',
      speed: 'Velocidad (máximo rodaje)',
    },
    ridePrioritiesShort: {
      comfort: 'Confort',
      balance: 'Equilibrio',
      speed: 'Velocidad',
    },
    calculatorModes: {
      basic: 'Básico',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: 'pulgadas',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} Presión de neumáticos: ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ Peso: ${rider} kg + ${bike} kg bici`
        : `⚖️ Peso: ${rider} kg + ${bike} kg bici + ${gear} kg equipaje`,
    shareTires: (details) => `🛞 Neumáticos: ${details}`,
    shareTiresSplit: (front, rear) => `🛞 Delantera: ${front} · Trasera: ${rear}`,
    sharePressure: (front, rear) => `🎯 Presión: Delantera ${front} · Trasera ${rear}`,
    shareRimWidth: (mm) => `llanta ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 Cuadro: ${label} (+5 % en la rueda trasera)` : `🔧 Cuadro: ${label}`,
    shareLuggage: (label) => `🧳 Equipaje: ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 Inflar a ${inflationC}°C: Delantera ${front} bar · Trasera ${rear} bar (para ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ Prioridad: Confort (−7 % de presión, ~+${watts} W)`,
    shareSpeed: '⚡ Prioridad: Velocidad (+7 % de presión)',
    shareRims: (material) => `🪶 Llantas: ${material} (−3.5 % de presión)`,
    shareHookless: '⚠️ Límite ETRTO Hookless aplicado (máx. 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ Límite para este ancho: máx. ${bar} bar`,
    shareSignature: 'Calculado con @BikeTPCbot',

    thermalCold: (inflationC, ridingC, pressures) =>
      `Inflado en caliente (${inflationC}) → con frío (${ridingC}) la presión baja a ${pressures}`,
    thermalColdCapped: (limit) =>
      `El inflado en el interior llega al límite de llanta ${limit} — ` +
      'fuera la presión quedará por debajo del objetivo',
    thermalRoom: (inflationC, pressures, limit) =>
      `Al pasar del frío al calor (${inflationC}) la presión sube a ${pressures} — ` +
      `por encima del límite de llanta ${limit}, desinfla un poco`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `Inflado en fresco (${inflationC}) → con calor (${ridingC}) la presión sube a ${pressures}`,
    thermalOverLimit: (limit) =>
      ` — por encima del límite de llanta ${limit}, desinfla un poco`,
  },
  it: {
    appTitle: 'Pressione delle gomme',
    appSubtitle: 'Calcolata su peso e gomma — messa a punto in modalità Pro',
    languageLabel: 'Lingua dell’interfaccia',
    myBikes: 'Le mie bici',
    savedBikeLabel: 'Bici salvata',
    newCalculation: 'Nuovo / Calcolo attuale',
    saveNew: 'Salva nuova',
    reset: 'Reimposta',
    unsavedChanges: 'Modifiche non salvate',
    update: 'Aggiorna',
    rename: 'Rinomina',
    delete: 'Elimina',
    deleteConfirm: (name) => `Eliminare la bici «${name}»?`,
    bikeNamePrompt: 'Nome della bici',
    defaultBikeName: 'La mia bici',
    suggestedBikeName: (index) => `Bici ${index}`,
    feedbackLink: 'Trovato un bug o hai un’idea? Scrivi al bot',

    massTitle: 'Massa del sistema',
    riderLabel: 'Ciclista',
    bikeLabel: 'Bici',
    gearLabel: 'Bagaglio',
    kgUnit: 'kg',

    tireSection: 'Gomma',
    tireWidth: 'Larghezza gomma',
    tubeTypeLabel: 'Tipo di montaggio',
    tireSetupLabel: 'Montaggio',
    bikeConditions: 'Bici e condizioni',
    bikeTypeLabel: 'Tipo di bici',
    wheelDiameterLabel: 'Misura ruota',
    surfaceLabel: 'Fondo',
    proTitle: 'Impostazioni Pro',
    ridePriorityLabel: 'Priorità di guida',
    ridePriorityHint:
      'Comfort −7% di pressione (più morbida, più grip) · Equilibrio — base calibrata · Velocità +7% (più dura, scorre di più)',
    inflationTempLabel: 'Gonfiaggio',
    ridingTempLabel: 'Fuori',
    rimInflationLabel: 'Stimare l’allargamento sul cerchio',
    rimInflationOnHint: 'Larghezza sul cerchio = nominale + correzione della larghezza interna',
    rimInflationOffHint: 'Si usa la larghezza misurata — la correzione cerchio è disattivata',
    sameSetupLabel: 'Stesso montaggio per entrambe le ruote',
    sameSetupOnHint: 'Larghezza, cerchio e carcassa valgono subito per entrambe le ruote',
    sameSetupOffHint: 'Ruota anteriore e posteriore si regolano separatamente',
    mtbFrameLabel: 'Tipo di telaio MTB',
    mtbFrameHint:
      'Front — triangolo posteriore rigido, posizione più avanzata · Full — l’ammortizzatore assorbe i colpi',
    modeAriaLabel: 'Modalità di calcolo',
    tireWidthUnitAriaLabel: 'Unità di larghezza della gomma',
    decreaseAria: (label) => `Riduci: ${label}`,
    increaseAria: (label) => `Aumenta: ${label}`,

    frontWheelTitle: 'Ruota anteriore',
    rearWheelTitle: 'Ruota posteriore',
    bothWheelsTitle: 'Ruota anteriore e posteriore',
    frontBadge: 'ANT',
    rearBadge: 'POST',
    bothBadge: 'ANT + POST',
    rimInnerWidthLabel: 'Larghezza interna cerchio',
    rimTypeLabel: 'Tipo di cerchio',
    rimMaterialLabel: 'Materiale cerchio',
    casingLabel: 'Carcassa (TPI)',
    copyFromFront: 'Copia dall’anteriore',
    hooklessHint: 'Spallette dritte — limite di pressione rigido di 5.0 BAR (72.5 PSI)',

    luggageTitle: 'Distribuzione del carico',
    quickPresetsAriaLabel: 'Preset rapidi',
    presetRoad: 'Strada 28',
    presetGravel: 'Gravel 40',
    presetMtb: 'MTB 2.25"',

    recommendedPressure: 'Pressione consigliata',
    pressureUnitAriaLabel: 'Unità di pressione',
    frontLabel: 'Anteriore',
    rearLabel: 'Posteriore',
    axleSplitAria: (frontPercent, rearPercent) =>
      `Ripartizione del carico: anteriore ${frontPercent}%, posteriore ${rearPercent}%`,
    crossSectionEstimate: 'Tratteggio — larghezza nominale, riempimento — larghezza reale sul cerchio',
    crossSectionMeasured:
      'Si usa la larghezza misurata — l’allargamento sul cerchio è ignorato',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: nominale ${nominal}, sul cerchio ${effective}`,
    hooklessBadgeTitle: 'Limite di sicurezza ETRTO applicato',
    hooklessBadgeText: 'Per i cerchi Hookless la pressione massima è 5.0 bar (72.5 psi).',
    widthCeilingBadgeTitle: 'Limite di pressione di questa larghezza applicato',
    widthCeilingNoLimit: 'La pressione è stata ridotta al limite sicuro di questa larghezza.',
    widthCeilingMax: (bar) =>
      `Questa larghezza consente al massimo ${bar} bar — la pressione è stata ridotta al limite sicuro.`,
    temperatureBadgeTitle: 'Correzione di temperatura',
    temperaturePressures: (front, rear) => `: anteriore ${front} · posteriore ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `Gonfia in casa (${inflationC} °C)${pressures} ` +
      `(fuori a ${ridingC} °C la pressione ${rises ? 'salirà' : 'scenderà'} al valore obiettivo).`,
    comfortNote: (watts) =>
      'Modalità comfort: pressione ridotta del 7 % per più grip e assorbimento ' +
      `(circa +${watts} W di resistenza al rotolamento).`,
    copyIdle: 'Copia per la chat',
    copyCopied: 'Copiato ✓',
    copyFailed: 'Copia non riuscita',

    starsTitle: 'Sostieni il calcolatore',
    starsSubtitle: 'Una tantum, senza abbonamento — tutte le stelle che vuoi.',
    starsCustomOpen: 'Quantità libera',
    starsCustomClose: 'Nascondi quantità libera',
    starsCustomAria: (min, max) => `Quantità di stelle libera, da ${min} a ${max}`,
    starsCustomPlaceholder: '20, 32 o 700',
    starsSend: 'Invia',
    starsInvalid: (min, max) => `Inserisci un numero intero da ${min} a ${max}`,
    starsPaid: 'Grazie per sostenere il progetto!',
    starsCancelled: 'Pagamento annullato — nessuna stella addebitata.',
    starsPending: 'Pagamento in corso — la finestra di pagamento è ancora aperta.',
    starsFailed: 'Il pagamento non è andato a buon fine. Riprova.',
    starsError: 'Il servizio di pagamento non è disponibile al momento. Riprova più tardi.',
    starsNotConfigured:
      'Le donazioni in stelle arriveranno presto — grazie per l’interesse!',
    starsOutsideTelegram: 'Apri la mini app in Telegram per inviare stelle.',
    starsUnsupportedClient:
      'Aggiorna Telegram per sostenere il progetto con le stelle.',

    bikeTypes: {
      road: 'Strada',
      tt: 'Cronometro (TT)',
      track: 'Pista',
      gravel: 'Gravel',
      cyclocross: 'Ciclocross',
      mtb_xc: 'MTB cross-country',
      mtb_trail: 'MTB trail',
      mtb_enduro: 'MTB enduro',
      mtb_dh: 'MTB downhill',
      bmx_race: 'BMX gara',
      bmx_park: 'BMX park / street',
      dirt: 'Dirt / slopestyle',
      fat: 'Fatbike',
      folding: 'Pieghevole',
      city: 'Città / Minivelo / Pieghevole',
      touring: 'Cicloturismo',
      cargo: 'Cargo bike',
    },
    bikeTypeGroups: {
      road_track: 'Strada e pista',
      gravel_cross: 'Gravel e cross',
      mtb: 'MTB',
      extreme: 'Estremo e acrobatico',
      other: 'Altro',
    },
    surfaces: {
      dry_asphalt: 'Asfalto asciutto',
      wet_asphalt: 'Asfalto bagnato',
      cobbles: 'Pavé / lastre',
      gravel_light: 'Ghiaia leggera / terra',
      gravel_rough: 'Ghiaia grossa',
      mtb_trail: 'Trail MTB / radici',
      mud_snow_sand: 'Fango / neve / sabbia',
    },
    tubeTypes: {
      tubes: 'Camere d’aria',
      tubeless: 'Tubeless',
      tubeless_insert: 'Tubeless + inserto',
      tubular: 'Tubolari',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: 'Bikepacking (borsa telaio / manubrio / reggisella)',
      rear_rack: 'Portapacchi posteriore / borse',
      full_touring: 'Portapacchi anteriore + posteriore',
      front_cargo: 'Carico anteriore / cestino / cargo',
    },
    luggageShort: {
      bikepacking: 'Bikepacking',
      rear_rack: 'Posteriore',
      full_touring: 'Davanti e dietro',
      front_cargo: 'Carico anteriore',
    },
    mtbSuspension: {
      hardtail: 'Front',
      full_suspension: 'Full',
    },
    rimTypes: {
      hooked: 'Con gancio (Hooked)',
      hookless: 'Senza gancio (Hookless)',
    },
    rimMaterials: {
      alloy: 'Alluminio',
      carbon: 'Carbonio',
    },
    casings: {
      race: 'Gara / flessibile (120+ TPI)',
      standard: 'Standard (60–120 TPI)',
      reinforced: 'Rinforzata / antiforatura (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'Comfort (morbidezza e grip)',
      balance: 'Equilibrio (pressione ottimale)',
      speed: 'Velocità (scorrimento max)',
    },
    ridePrioritiesShort: {
      comfort: 'Comfort',
      balance: 'Equilibrio',
      speed: 'Velocità',
    },
    calculatorModes: {
      basic: 'Base',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: 'pollici',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} Pressione gomme: ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ Peso: ${rider} kg + ${bike} kg bici`
        : `⚖️ Peso: ${rider} kg + ${bike} kg bici + ${gear} kg bagaglio`,
    shareTires: (details) => `🛞 Gomme: ${details}`,
    shareTiresSplit: (front, rear) => `🛞 Anteriore: ${front} · Posteriore: ${rear}`,
    sharePressure: (front, rear) => `🎯 Pressione: Anteriore ${front} · Posteriore ${rear}`,
    shareRimWidth: (mm) => `cerchio ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail
        ? `🔧 Telaio: ${label} (+5 % sulla ruota posteriore)`
        : `🔧 Telaio: ${label}`,
    shareLuggage: (label) => `🧳 Bagaglio: ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 Gonfia a ${inflationC}°C: Anteriore ${front} bar · Posteriore ${rear} bar (per ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ Priorità: Comfort (−7 % di pressione, ~+${watts} W)`,
    shareSpeed: '⚡ Priorità: Velocità (+7 % di pressione)',
    shareRims: (material) => `🪶 Cerchi: ${material} (−3.5 % di pressione)`,
    shareHookless: '⚠️ Limite ETRTO Hookless applicato (max 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ Limite per questa larghezza: max ${bar} bar`,
    shareSignature: 'Calcolato con @BikeTPCbot',

    thermalCold: (inflationC, ridingC, pressures) =>
      `Gonfiata al caldo (${inflationC}) → al freddo (${ridingC}) la pressione scende a ${pressures}`,
    thermalColdCapped: (limit) =>
      `Il gonfiaggio in casa tocca il limite del cerchio ${limit} — ` +
      'fuori la pressione sarà sotto il target',
    thermalRoom: (inflationC, pressures, limit) =>
      `Portata dal freddo al caldo (${inflationC}) la pressione sale a ${pressures} — ` +
      `oltre il limite del cerchio ${limit}, sgonfia un po’`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `Gonfiata al fresco (${inflationC}) → al caldo (${ridingC}) la pressione sale a ${pressures}`,
    thermalOverLimit: (limit) =>
      ` — oltre il limite del cerchio ${limit}, sgonfia un po’`,
  },
  zh: {
    appTitle: '轮胎气压',
    appSubtitle: '按重量与轮胎计算 — 在 Pro 模式中精细微调',
    languageLabel: '界面语言',
    myBikes: '我的自行车',
    savedBikeLabel: '已保存的自行车',
    newCalculation: '新建 / 当前计算',
    saveNew: '保存新的',
    reset: '重置',
    unsavedChanges: '有未保存的更改',
    update: '更新',
    rename: '重命名',
    delete: '删除',
    deleteConfirm: (name) => `删除自行车“${name}”？`,
    bikeNamePrompt: '自行车名称',
    defaultBikeName: '我的自行车',
    suggestedBikeName: (index) => `自行车 ${index}`,
    feedbackLink: '发现 Bug 或有想法？请联系机器人',

    massTitle: '系统总重',
    riderLabel: '车手',
    bikeLabel: '自行车',
    gearLabel: '行李',
    kgUnit: 'kg',

    tireSection: '轮胎',
    tireWidth: '轮胎宽度',
    tubeTypeLabel: '内胎类型',
    tireSetupLabel: '配置',
    bikeConditions: '自行车与路况',
    bikeTypeLabel: '自行车类型',
    wheelDiameterLabel: '轮径',
    surfaceLabel: '路面',
    proTitle: 'Pro 设置',
    ridePriorityLabel: '骑行取向',
    ridePriorityHint:
      '舒适 −7% 气压（更软、更抓地）· 平衡 — 校准基准 · 速度 +7%（更硬、滚阻更低）',
    inflationTempLabel: '打气气温',
    ridingTempLabel: '室外气温',
    rimInflationLabel: '估算轮圈撑宽',
    rimInflationOnHint: '装上轮圈后的宽度 = 标称宽度 + 内宽修正',
    rimInflationOffHint: '采用实测宽度 — 轮圈修正已关闭',
    sameSetupLabel: '前后轮相同设置',
    sameSetupOnHint: '宽度、轮圈和帘布同时应用于两只车轮',
    sameSetupOffHint: '前后轮分别设置',
    mtbFrameLabel: '山地车车架类型',
    mtbFrameHint: '硬尾 — 后三角刚性、重心更靠前 · 全避震 — 避震器吸收冲击',
    modeAriaLabel: '计算模式',
    tireWidthUnitAriaLabel: '轮胎宽度单位',
    decreaseAria: (label) => `减少：${label}`,
    increaseAria: (label) => `增加：${label}`,

    frontWheelTitle: '前轮',
    rearWheelTitle: '后轮',
    bothWheelsTitle: '前后轮',
    frontBadge: '前',
    rearBadge: '后',
    bothBadge: '前后',
    rimInnerWidthLabel: '轮圈内宽',
    rimTypeLabel: '轮圈类型',
    rimMaterialLabel: '轮圈材质',
    casingLabel: '帘布密度 (TPI)',
    copyFromFront: '复制前轮设置',
    hooklessHint: '直边轮圈 — 气压严格上限 5.0 BAR (72.5 PSI)',

    luggageTitle: '行李分布',
    quickPresetsAriaLabel: '快捷预设',
    presetRoad: '公路 28',
    presetGravel: '砾石 40',
    presetMtb: '山地 2.25"',

    recommendedPressure: '推荐气压',
    pressureUnitAriaLabel: '气压单位',
    frontLabel: '前',
    rearLabel: '后',
    axleSplitAria: (frontPercent, rearPercent) =>
      `载荷分配：前 ${frontPercent}%，后 ${rearPercent}%`,
    crossSectionEstimate: '虚线 — 标称宽度，填充 — 装上轮圈后的实际宽度',
    crossSectionMeasured: '采用实测宽度 — 不考虑轮圈撑宽',
    crossSectionAria: (title, nominal, effective) =>
      `${title}：标称 ${nominal}，装上轮圈 ${effective}`,
    hooklessBadgeTitle: '已应用 ETRTO 安全限制',
    hooklessBadgeText: 'Hookless 无钩轮圈的最大气压限制为 5.0 bar (72.5 psi)。',
    widthCeilingBadgeTitle: '已应用该宽度的气压上限',
    widthCeilingNoLimit: '气压已降至该宽度对应的安全上限。',
    widthCeilingMax: (bar) => `该轮胎宽度最高 ${bar} bar — 气压已降至安全上限。`,
    temperatureBadgeTitle: '温度修正',
    temperaturePressures: (front, rear) => `：前 ${front} · 后 ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `室内打气（${inflationC} °C）${pressures} ` +
      `（室外 ${ridingC} °C 时气压将${rises ? '升高' : '降低'}到目标值）。`,
    comfortNote: (watts) =>
      `舒适模式：气压降低 7%，以获得更好的抓地与减震（滚阻约增加 ${watts} W）。`,
    copyIdle: '复制用于聊天',
    copyCopied: '已复制 ✓',
    copyFailed: '复制失败',

    starsTitle: '支持这个计算器',
    starsSubtitle: '一次性赞助，无需订阅 — 愿意给多少星就给多少。',
    starsCustomOpen: '自定义数量',
    starsCustomClose: '收起自定义数量',
    starsCustomAria: (min, max) => `自定义星星数量，${min} 到 ${max}`,
    starsCustomPlaceholder: '20、32 或 700',
    starsSend: '发送',
    starsInvalid: (min, max) => `请输入 ${min} 到 ${max} 之间的整数`,
    starsPaid: '感谢支持这个项目！',
    starsCancelled: '支付已取消 — 未扣除星星。',
    starsPending: '付款处理中 — 支付窗口仍然打开。',
    starsFailed: '支付未成功，请再试一次。',
    starsError: '支付服务暂时不可用，请稍后再试。',
    starsNotConfigured: '星星赞助即将上线 — 感谢关注！',
    starsOutsideTelegram: '请在 Telegram 中打开小程序以发送星星。',
    starsUnsupportedClient: '请更新 Telegram 以便用星星支持项目。',

    bikeTypes: {
      road: '公路车',
      tt: '计时赛 (TT)',
      track: '场地车',
      gravel: '砾石车',
      cyclocross: '公路越野',
      mtb_xc: '山地越野 (XC)',
      mtb_trail: '山地林道 (Trail)',
      mtb_enduro: '山地耐力 (Enduro)',
      mtb_dh: '山地速降 (DH)',
      bmx_race: 'BMX 竞速',
      bmx_park: 'BMX 公园 / 街式',
      dirt: '泥地 / 坡面障碍',
      fat: '胖胎车',
      folding: '折叠车',
      city: '城市 / 小轮径 / 折叠',
      touring: '旅行车',
      cargo: '载货车',
    },
    bikeTypeGroups: {
      road_track: '公路与场地',
      gravel_cross: '砾石与越野',
      mtb: '山地车',
      extreme: '极限与特技',
      other: '其他',
    },
    surfaces: {
      dry_asphalt: '干燥柏油路',
      wet_asphalt: '湿滑柏油路',
      cobbles: '石板路 / 铺装砖',
      gravel_light: '轻度砾石 / 土路',
      gravel_rough: '粗砾石',
      mtb_trail: '山地林道 / 树根',
      mud_snow_sand: '泥地 / 雪地 / 沙地',
    },
    tubeTypes: {
      tubes: '内胎',
      tubeless: '真空胎',
      tubeless_insert: '真空胎 + 内衬',
      tubular: '管胎',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: '背包装载（车架包 / 车把 / 座管）',
      rear_rack: '后货架 / 驮包',
      full_touring: '前后货架',
      front_cargo: '前部载货 / 车筐 / 载货',
    },
    luggageShort: {
      bikepacking: '背包装载',
      rear_rack: '后货架',
      full_touring: '前后',
      front_cargo: '前部载货',
    },
    mtbSuspension: {
      hardtail: '硬尾',
      full_suspension: '全避震',
    },
    rimTypes: {
      hooked: '有钩 (Hooked)',
      hookless: '无钩 (Hookless)',
    },
    rimMaterials: {
      alloy: '铝合金',
      carbon: '碳纤维',
    },
    casings: {
      race: '竞速 / 柔韧 (120+ TPI)',
      standard: '标准 (60–120 TPI)',
      reinforced: '加强 / 防刺 (27–60 TPI)',
    },
    ridePriorities: {
      comfort: '舒适（柔软与抓地）',
      balance: '平衡（最佳气压）',
      speed: '速度（最低滚阻）',
    },
    ridePrioritiesShort: {
      comfort: '舒适',
      balance: '平衡',
      speed: '速度',
    },
    calculatorModes: {
      basic: '基础',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: '毫米',
      in: '英寸',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} 轮胎气压：${bike}（${surface}）`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ 重量：${rider} kg + ${bike} kg 车重`
        : `⚖️ 重量：${rider} kg + ${bike} kg 车重 + ${gear} kg 行李`,
    shareTires: (details) => `🛞 轮胎：${details}`,
    shareTiresSplit: (front, rear) => `🛞 前：${front} · 后：${rear}`,
    sharePressure: (front, rear) => `🎯 气压：前 ${front} · 后 ${rear}`,
    shareRimWidth: (mm) => `轮圈 ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 车架：${label}（后轮 +5%）` : `🔧 车架：${label}`,
    shareLuggage: (label) => `🧳 行李：${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 ${inflationC}°C 打气：前 ${front} bar · 后 ${rear} bar（目标 ${ridingC}°C）`,
    shareComfort: (watts) => `🛋️ 取向：舒适（气压 −7%，约 +${watts} W）`,
    shareSpeed: '⚡ 取向：速度（气压 +7%）',
    shareRims: (material) => `🪶 轮圈：${material}（气压 −3.5%）`,
    shareHookless: '⚠️ 已考虑 ETRTO Hookless 限制（最高 5.0 bar）',
    shareWidthCeiling: (bar) => `⚠️ 该宽度的气压上限：最高 ${bar} bar`,
    shareSignature: '由 @BikeTPCbot 计算',

    thermalCold: (inflationC, ridingC, pressures) =>
      `在温暖处打气（${inflationC}）→ 到寒冷处（${ridingC}）气压会降到 ${pressures}`,
    thermalColdCapped: (limit) =>
      `室内打气已达到轮圈上限 ${limit} — 室外气压将低于目标值`,
    thermalRoom: (inflationC, pressures, limit) =>
      `从寒冷处带到温暖处（${inflationC}）气压会升到 ${pressures} — ` +
      `超过轮圈上限 ${limit}，请放掉一点气`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `在凉爽处打气（${inflationC}）→ 到炎热处（${ridingC}）气压会升到 ${pressures}`,
    thermalOverLimit: (limit) => ` — 超过轮圈上限 ${limit}，请放掉一点气`,
  },
  ja: {
    appTitle: 'タイヤ空気圧',
    appSubtitle: '重量とタイヤから計算 — Pro モードで微調整',
    languageLabel: '表示言語',
    myBikes: 'マイバイク',
    savedBikeLabel: '保存したバイク',
    newCalculation: '新規 / 現在の計算',
    saveNew: '新規保存',
    reset: 'リセット',
    unsavedChanges: '未保存の変更があります',
    update: '更新',
    rename: '名前を変更',
    delete: '削除',
    deleteConfirm: (name) => `バイク「${name}」を削除しますか？`,
    bikeNamePrompt: 'バイク名',
    defaultBikeName: 'マイバイク',
    suggestedBikeName: (index) => `バイク ${index}`,
    feedbackLink: 'バグやアイデアがありますか？ボットへどうぞ',

    massTitle: 'システム重量',
    riderLabel: 'ライダー',
    bikeLabel: 'バイク',
    gearLabel: '荷物',
    kgUnit: 'kg',

    tireSection: 'タイヤ',
    tireWidth: 'タイヤ幅',
    tubeTypeLabel: 'チューブの種類',
    tireSetupLabel: 'セットアップ',
    bikeConditions: 'バイクと条件',
    bikeTypeLabel: 'バイクの種類',
    wheelDiameterLabel: 'ホイールサイズ',
    surfaceLabel: '路面',
    proTitle: 'Pro 設定',
    ridePriorityLabel: '走行優先度',
    ridePriorityHint:
      'コンフォート −7% 空気圧（柔らかくグリップ重視）· バランス — 校正済みの基準 · スピード +7%（硬めでよく転がる）',
    inflationTempLabel: '空気を入れる気温',
    ridingTempLabel: '外気温',
    rimInflationLabel: 'リムによる広がりを推定',
    rimInflationOnHint: 'リム上の幅 = 公称幅 + リム内幅の補正',
    rimInflationOffHint: '実測幅を使用 — リム補正はオフ',
    sameSetupLabel: '前後同じ設定',
    sameSetupOnHint: '幅・リム・ケーシングを両輪に同時に適用',
    sameSetupOffHint: '前輪と後輪を個別に設定',
    mtbFrameLabel: 'MTB フレームタイプ',
    mtbFrameHint:
      'ハードテイル — リア三角が剛性でやや前寄り · フルサスペンション — ショックが衝撃を吸収',
    modeAriaLabel: '計算モード',
    tireWidthUnitAriaLabel: 'タイヤ幅の単位',
    decreaseAria: (label) => `減らす: ${label}`,
    increaseAria: (label) => `増やす: ${label}`,

    frontWheelTitle: '前輪',
    rearWheelTitle: '後輪',
    bothWheelsTitle: '前輪と後輪',
    frontBadge: '前',
    rearBadge: '後',
    bothBadge: '前 + 後',
    rimInnerWidthLabel: 'リム内幅',
    rimTypeLabel: 'リムの種類',
    rimMaterialLabel: 'リム素材',
    casingLabel: 'ケーシング (TPI)',
    copyFromFront: '前輪からコピー',
    hooklessHint: 'ストレートウォール — 空気圧の上限は 5.0 BAR (72.5 PSI)',

    luggageTitle: '荷物の配置',
    quickPresetsAriaLabel: 'クイックプリセット',
    presetRoad: 'ロード 28',
    presetGravel: 'グラベル 40',
    presetMtb: 'MTB 2.25"',

    recommendedPressure: '推奨空気圧',
    pressureUnitAriaLabel: '空気圧の単位',
    frontLabel: '前',
    rearLabel: '後',
    axleSplitAria: (frontPercent, rearPercent) =>
      `荷重配分: 前 ${frontPercent}%、後 ${rearPercent}%`,
    crossSectionEstimate: '破線 — 公称幅、塗り — リム上の実幅',
    crossSectionMeasured: '実測幅を使用 — リムによる広がりは考慮しません',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: 公称 ${nominal}、リム上 ${effective}`,
    hooklessBadgeTitle: 'ETRTO の安全上限を適用しました',
    hooklessBadgeText: 'フックレスリムは最大 5.0 bar (72.5 psi) までです。',
    widthCeilingBadgeTitle: 'このタイヤ幅の上限を適用しました',
    widthCeilingNoLimit: 'このタイヤ幅の安全上限まで空気圧を下げました。',
    widthCeilingMax: (bar) =>
      `このタイヤ幅では最大 ${bar} bar — 安全上限まで空気圧を下げました。`,
    temperatureBadgeTitle: '気温補正',
    temperaturePressures: (front, rear) => `：前 ${front} · 後 ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `屋内で空気を入れる（${inflationC} °C）${pressures} ` +
      `（外気 ${ridingC} °C では目標値まで${rises ? '上がり' : '下がり'}ます）。`,
    comfortNote: (watts) =>
      'コンフォートモード: グリップと振動吸収のため空気圧を 7 % 下げています ' +
      `（転がり抵抗は約 +${watts} W）。`,
    copyIdle: 'チャット用にコピー',
    copyCopied: 'コピーしました ✓',
    copyFailed: 'コピーできませんでした',

    starsTitle: '計算機を応援する',
    starsSubtitle: 'サブスクなしの単発 — 気軽な数のスターで。',
    starsCustomOpen: '数量を指定',
    starsCustomClose: '数量指定を閉じる',
    starsCustomAria: (min, max) => `スターの数量（${min} 〜 ${max}）`,
    starsCustomPlaceholder: '20、32、700',
    starsSend: '送信',
    starsInvalid: (min, max) => `${min} 〜 ${max} の整数を入力してください`,
    starsPaid: 'ご支援ありがとうございます！',
    starsCancelled: '支払いはキャンセルされました — スターは消費されていません。',
    starsPending: '支払いを処理中です — 支払い画面はまだ開いています。',
    starsFailed: '支払いに失敗しました。もう一度お試しください。',
    starsError: '支払いサービスが一時的に利用できません。後でもう一度お試しください。',
    starsNotConfigured: 'スターでの支援は近日公開 — ご関心ありがとうございます！',
    starsOutsideTelegram: 'スターを送るには Telegram でミニアプリを開いてください。',
    starsUnsupportedClient: 'スターで応援するには Telegram を更新してください。',

    bikeTypes: {
      road: 'ロード',
      tt: 'タイムトライアル (TT)',
      track: 'トラック',
      gravel: 'グラベル',
      cyclocross: 'シクロクロス',
      mtb_xc: 'MTB クロスカントリー',
      mtb_trail: 'MTB トレイル',
      mtb_enduro: 'MTB エンデューロ',
      mtb_dh: 'MTB ダウンヒル',
      bmx_race: 'BMX レース',
      bmx_park: 'BMX パーク / ストリート',
      dirt: 'ダート / スロープスタイル',
      fat: 'ファットバイク',
      folding: '折りたたみ',
      city: 'シティ / ミニベロ / 折りたたみ',
      touring: 'ツーリング',
      cargo: 'カーゴバイク',
    },
    bikeTypeGroups: {
      road_track: 'ロードとトラック',
      gravel_cross: 'グラベルとシクロクロス',
      mtb: 'MTB',
      extreme: 'エクストリームとトリック',
      other: 'その他',
    },
    surfaces: {
      dry_asphalt: 'ドライアスファルト',
      wet_asphalt: 'ウェットアスファルト',
      cobbles: '石畳 / 舗装タイル',
      gravel_light: '軽いグラベル / 土',
      gravel_rough: '粗いグラベル',
      mtb_trail: 'MTB トレイル / 根',
      mud_snow_sand: '泥 / 雪 / 砂',
    },
    tubeTypes: {
      tubes: 'チューブ',
      tubeless: 'チューブレス',
      tubeless_insert: 'チューブレス + インサート',
      tubular: 'チューブラー',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: 'バイクパッキング（フレームバッグ / ハンドル / シートポスト）',
      rear_rack: 'リアキャリア / パニア',
      full_touring: '前後キャリア',
      front_cargo: '前荷重 / バスケット / カーゴ',
    },
    luggageShort: {
      bikepacking: 'バイクパッキング',
      rear_rack: 'リアキャリア',
      full_touring: '前後',
      front_cargo: '前荷重',
    },
    mtbSuspension: {
      hardtail: 'ハードテイル',
      full_suspension: 'フルサスペンション',
    },
    rimTypes: {
      hooked: 'フックあり (Hooked)',
      hookless: 'フックなし (Hookless)',
    },
    rimMaterials: {
      alloy: 'アルミ',
      carbon: 'カーボン',
    },
    casings: {
      race: 'レース / しなやか (120+ TPI)',
      standard: 'スタンダード (60–120 TPI)',
      reinforced: '強化 / パンク防止 (27–60 TPI)',
    },
    ridePriorities: {
      comfort: 'コンフォート（しなやかさとグリップ）',
      balance: 'バランス（最適な空気圧）',
      speed: 'スピード（最高の転がり）',
    },
    ridePrioritiesShort: {
      comfort: 'コンフォート',
      balance: 'バランス',
      speed: 'スピード',
    },
    calculatorModes: {
      basic: 'ベーシック',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: 'インチ',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} タイヤ空気圧：${bike}（${surface}）`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ 重量：${rider} kg + ${bike} kg 車体`
        : `⚖️ 重量：${rider} kg + ${bike} kg 車体 + ${gear} kg 荷物`,
    shareTires: (details) => `🛞 タイヤ：${details}`,
    shareTiresSplit: (front, rear) => `🛞 前：${front} · 後：${rear}`,
    sharePressure: (front, rear) => `🎯 空気圧：前 ${front} · 後 ${rear}`,
    shareRimWidth: (mm) => `リム ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 フレーム：${label}（後輪 +5%）` : `🔧 フレーム：${label}`,
    shareLuggage: (label) => `🧳 荷物：${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 ${inflationC}°C で空気を入れる：前 ${front} bar · 後 ${rear} bar（目標 ${ridingC}°C）`,
    shareComfort: (watts) => `🛋️ 優先度：コンフォート（空気圧 −7%、約 +${watts} W）`,
    shareSpeed: '⚡ 優先度：スピード（空気圧 +7%）',
    shareRims: (material) => `🪶 リム：${material}（空気圧 −3.5%）`,
    shareHookless: '⚠️ ETRTO フックレスの上限を考慮（最大 5.0 bar）',
    shareWidthCeiling: (bar) => `⚠️ このタイヤ幅の上限：最大 ${bar} bar`,
    shareSignature: '@BikeTPCbot で計算',

    thermalCold: (inflationC, ridingC, pressures) =>
      `暖かい場所で空気を入れる（${inflationC}）→ 寒冷地（${ridingC}）では ${pressures} まで下がります`,
    thermalColdCapped: (limit) =>
      `屋内の空気入れはリム上限 ${limit} に達します — 外では目標値を下回ります`,
    thermalRoom: (inflationC, pressures, limit) =>
      `寒い場所から暖かい場所（${inflationC}）へ移すと ${pressures} まで上がります — ` +
      `リム上限 ${limit} を超えるので少し空気を抜いてください`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `涼しい場所で空気を入れる（${inflationC}）→ 暑い場所（${ridingC}）では ${pressures} まで上がります`,
    thermalOverLimit: (limit) =>
      ` — リム上限 ${limit} を超えるので少し空気を抜いてください`,
  },
  ko: {
    appTitle: '타이어 공기압',
    appSubtitle: '무게와 타이어로 계산 — Pro 모드에서 세밀 조정',
    languageLabel: '표시 언어',
    myBikes: '내 자전거',
    savedBikeLabel: '저장된 자전거',
    newCalculation: '새 계산 / 현재 계산',
    saveNew: '새로 저장',
    reset: '초기화',
    unsavedChanges: '저장되지 않은 변경이 있습니다',
    update: '업데이트',
    rename: '이름 변경',
    delete: '삭제',
    deleteConfirm: (name) => `자전거 '${name}'을(를) 삭제할까요?`,
    bikeNamePrompt: '자전거 이름',
    defaultBikeName: '내 자전거',
    suggestedBikeName: (index) => `자전거 ${index}`,
    feedbackLink: '버그나 아이디어가 있나요? 봇에게 알려주세요',

    massTitle: '시스템 무게',
    riderLabel: '라이더',
    bikeLabel: '자전거',
    gearLabel: '짐',
    kgUnit: 'kg',

    tireSection: '타이어',
    tireWidth: '타이어 폭',
    tubeTypeLabel: '튜브 종류',
    tireSetupLabel: '세팅',
    bikeConditions: '자전거와 조건',
    bikeTypeLabel: '자전거 종류',
    wheelDiameterLabel: '휠 크기',
    surfaceLabel: '노면',
    proTitle: 'Pro 설정',
    ridePriorityLabel: '주행 우선순위',
    ridePriorityHint:
      '컴포트 −7% 공기압(더 부드럽고 그립 향상) · 밸런스 — 보정된 기준 · 스피드 +7%(더 단단하고 잘 굴러감)',
    inflationTempLabel: '공기 주입 기온',
    ridingTempLabel: '바깥 기온',
    rimInflationLabel: '림 팽창 반영',
    rimInflationOnHint: '림 장착 폭 = 공칭 폭 + 림 내부 폭 보정',
    rimInflationOffHint: '실측 폭 사용 — 림 보정이 꺼져 있습니다',
    sameSetupLabel: '앞뒤 동일 설정',
    sameSetupOnHint: '폭, 림, 카커스가 두 바퀴에 함께 적용됩니다',
    sameSetupOffHint: '앞바퀴와 뒷바퀴를 따로 설정합니다',
    mtbFrameLabel: 'MTB 프레임 타입',
    mtbFrameHint:
      '하드테일 — 리어 트라이앵글이 단단하고 자세가 앞쪽 · 풀서스펜션 — 쇼크가 충격을 흡수',
    modeAriaLabel: '계산 모드',
    tireWidthUnitAriaLabel: '타이어 폭 단위',
    decreaseAria: (label) => `줄이기: ${label}`,
    increaseAria: (label) => `늘리기: ${label}`,

    frontWheelTitle: '앞바퀴',
    rearWheelTitle: '뒷바퀴',
    bothWheelsTitle: '앞바퀴와 뒷바퀴',
    frontBadge: '앞',
    rearBadge: '뒤',
    bothBadge: '앞 + 뒤',
    rimInnerWidthLabel: '림 내부 폭',
    rimTypeLabel: '림 타입',
    rimMaterialLabel: '림 재질',
    casingLabel: '카커스 (TPI)',
    copyFromFront: '앞바퀴에서 복사',
    hooklessHint: '스트레이트 월 — 공기압 상한 5.0 BAR (72.5 PSI)',

    luggageTitle: '짐 배분',
    quickPresetsAriaLabel: '빠른 프리셋',
    presetRoad: '로드 28',
    presetGravel: '그래블 40',
    presetMtb: 'MTB 2.25"',

    recommendedPressure: '권장 공기압',
    pressureUnitAriaLabel: '공기압 단위',
    frontLabel: '앞',
    rearLabel: '뒤',
    axleSplitAria: (frontPercent, rearPercent) =>
      `하중 배분: 앞 ${frontPercent}%, 뒤 ${rearPercent}%`,
    crossSectionEstimate: '점선 — 공칭 폭, 채움 — 림 장착 실측 폭',
    crossSectionMeasured: '실측 폭을 사용 — 림 팽창은 반영하지 않습니다',
    crossSectionAria: (title, nominal, effective) =>
      `${title}: 공칭 ${nominal}, 림 장착 ${effective}`,
    hooklessBadgeTitle: 'ETRTO 안전 한도가 적용되었습니다',
    hooklessBadgeText: '훅리스 림은 최대 5.0 bar (72.5 psi)까지입니다.',
    widthCeilingBadgeTitle: '이 타이어 폭의 상한이 적용되었습니다',
    widthCeilingNoLimit: '이 타이어 폭의 안전 상한까지 공기압을 낮췄습니다.',
    widthCeilingMax: (bar) =>
      `이 타이어 폭은 최대 ${bar} bar — 안전 상한까지 공기압을 낮췄습니다.`,
    temperatureBadgeTitle: '온도 보정',
    temperaturePressures: (front, rear) => `: 앞 ${front} · 뒤 ${rear}`,
    temperatureHint: (inflationC, ridingC, pressures, rises) =>
      `실내에서 공기 주입(${inflationC} °C)${pressures} ` +
      `(바깥 ${ridingC} °C에서 목표값까지 ${rises ? '올라갑니다' : '내려갑니다'}).`,
    comfortNote: (watts) =>
      '컴포트 모드: 그립과 진동 흡수를 위해 공기압을 7 % 낮췄습니다 ' +
      `(구름 저항 약 +${watts} W).`,
    copyIdle: '채팅용으로 복사',
    copyCopied: '복사됨 ✓',
    copyFailed: '복사 실패',

    starsTitle: '계산기 후원하기',
    starsSubtitle: '구독 없는 일회 후원 — 원하는 만큼의 별로.',
    starsCustomOpen: '직접 입력',
    starsCustomClose: '직접 입력 닫기',
    starsCustomAria: (min, max) => `별 개수 직접 입력, ${min} ~ ${max}`,
    starsCustomPlaceholder: '20, 32 또는 700',
    starsSend: '보내기',
    starsInvalid: (min, max) => `${min} ~ ${max} 사이의 정수를 입력하세요`,
    starsPaid: '프로젝트를 후원해 주셔서 감사합니다!',
    starsCancelled: '결제가 취소되었습니다 — 별이 차감되지 않았습니다.',
    starsPending: '결제를 처리 중입니다 — 결제 창이 아직 열려 있습니다.',
    starsFailed: '결제가 실패했습니다. 다시 시도해 주세요.',
    starsError: '결제 서비스를 일시적으로 사용할 수 없습니다. 나중에 다시 시도해 주세요.',
    starsNotConfigured: '별 후원이 곧 열립니다 — 관심 가져 주셔서 감사합니다!',
    starsOutsideTelegram: '별을 보내려면 Telegram에서 미니 앱을 여세요.',
    starsUnsupportedClient: '별로 후원하려면 Telegram을 업데이트하세요.',

    bikeTypes: {
      road: '로드',
      tt: '타임 트라이얼 (TT)',
      track: '트랙',
      gravel: '그래블',
      cyclocross: '사이클로크로스',
      mtb_xc: 'MTB 크로스컨트리',
      mtb_trail: 'MTB 트레일',
      mtb_enduro: 'MTB 엔듀로',
      mtb_dh: 'MTB 다운힐',
      bmx_race: 'BMX 레이스',
      bmx_park: 'BMX 파크 / 스트리트',
      dirt: '더트 / 슬로프스타일',
      fat: '팻바이크',
      folding: '폴딩',
      city: '시티 / 미니벨로 / 폴딩',
      touring: '투어링',
      cargo: '카고바이크',
    },
    bikeTypeGroups: {
      road_track: '로드 및 트랙',
      gravel_cross: '그래블 및 크로스',
      mtb: 'MTB',
      extreme: '익스트림 및 트릭',
      other: '기타',
    },
    surfaces: {
      dry_asphalt: '마른 아스팔트',
      wet_asphalt: '젖은 아스팔트',
      cobbles: '자갈돌 / 보도블록',
      gravel_light: '가벼운 그래블 / 흙길',
      gravel_rough: '거친 그래블',
      mtb_trail: 'MTB 트레일 / 뿌리',
      mud_snow_sand: '진흙 / 눈 / 모래',
    },
    tubeTypes: {
      tubes: '튜브',
      tubeless: '튜블리스',
      tubeless_insert: '튜블리스 + 인서트',
      tubular: '관형 타이어',
    },
    wheelDiameters: {
      '700c': '700c (28")',
      '650b': '650b (27.5")',
      '32': '32" (686 mm)',
      '29': '29"',
      '27.5': '27.5"',
      '26': '26"',
      '24': '24" (507 mm)',
      '20': '20" (406 mm)',
      '16': '16" (349 mm)',
    },
    luggage: {
      bikepacking: '바이크패킹 (프레임백 / 핸들바 / 싯포스트)',
      rear_rack: '리어 랙 / 패니어',
      full_touring: '앞 + 뒤 랙',
      front_cargo: '앞쪽 화물 / 바구니 / 카고',
    },
    luggageShort: {
      bikepacking: '바이크패킹',
      rear_rack: '리어 랙',
      full_touring: '앞뒤',
      front_cargo: '앞 화물',
    },
    mtbSuspension: {
      hardtail: '하드테일',
      full_suspension: '풀서스펜션',
    },
    rimTypes: {
      hooked: '훅 있음 (Hooked)',
      hookless: '훅 없음 (Hookless)',
    },
    rimMaterials: {
      alloy: '알루미늄',
      carbon: '카본',
    },
    casings: {
      race: '레이스 / 유연 (120+ TPI)',
      standard: '스탠더드 (60–120 TPI)',
      reinforced: '강화 / 펑크 방지 (27–60 TPI)',
    },
    ridePriorities: {
      comfort: '컴포트 (부드러움과 그립)',
      balance: '밸런스 (최적 공기압)',
      speed: '스피드 (최고 구름성)',
    },
    ridePrioritiesShort: {
      comfort: '컴포트',
      balance: '밸런스',
      speed: '스피드',
    },
    calculatorModes: {
      basic: '기본',
      pro: 'Pro',
    },
    tireWidthUnits: {
      mm: 'mm',
      in: '인치',
    },

    mmUnit: 'mm',
    shareHeader: (emoji, bike, surface) => `${emoji} 타이어 공기압: ${bike} (${surface})`,
    shareWeight: (rider, bike, gear) =>
      gear === null
        ? `⚖️ 무게: ${rider} kg + ${bike} kg 자전거`
        : `⚖️ 무게: ${rider} kg + ${bike} kg 자전거 + ${gear} kg 짐`,
    shareTires: (details) => `🛞 타이어: ${details}`,
    shareTiresSplit: (front, rear) => `🛞 앞: ${front} · 뒤: ${rear}`,
    sharePressure: (front, rear) => `🎯 공기압: 앞 ${front} · 뒤 ${rear}`,
    shareRimWidth: (mm) => `림 ${mm} mm`,
    shareFrame: (label, hardtail) =>
      hardtail ? `🔧 프레임: ${label} (뒷바퀴 +5%)` : `🔧 프레임: ${label}`,
    shareLuggage: (label) => `🧳 짐: ${label}`,
    shareTemperature: (inflationC, ridingC, front, rear) =>
      `🌡 ${inflationC}°C에서 공기 주입: 앞 ${front} bar · 뒤 ${rear} bar (목표 ${ridingC}°C)`,
    shareComfort: (watts) => `🛋️ 우선순위: 컴포트 (공기압 −7%, 약 +${watts} W)`,
    shareSpeed: '⚡ 우선순위: 스피드 (공기압 +7%)',
    shareRims: (material) => `🪶 림: ${material} (공기압 −3.5%)`,
    shareHookless: '⚠️ ETRTO 훅리스 한도 반영 (최대 5.0 bar)',
    shareWidthCeiling: (bar) => `⚠️ 이 타이어 폭의 한도: 최대 ${bar} bar`,
    shareSignature: '@BikeTPCbot에서 계산',

    thermalCold: (inflationC, ridingC, pressures) =>
      `따뜻한 곳에서 공기 주입(${inflationC}) → 추운 곳(${ridingC})에서 공기압이 ${pressures}까지 떨어집니다`,
    thermalColdCapped: (limit) =>
      `실내 공기 주입이 림 한도 ${limit}에 도달합니다 — 바깥에서는 목표값보다 낮아집니다`,
    thermalRoom: (inflationC, pressures, limit) =>
      `추운 곳에서 따뜻한 곳(${inflationC})으로 옮기면 ${pressures}까지 올라갑니다 — ` +
      `림 한도 ${limit}를 넘으니 공기를 조금 빼세요`,
    thermalHot: (inflationC, ridingC, pressures) =>
      `서늘한 곳에서 공기 주입(${inflationC}) → 더운 곳(${ridingC})에서 ${pressures}까지 올라갑니다`,
    thermalOverLimit: (limit) => ` — 림 한도 ${limit}를 넘으니 공기를 조금 빼세요`,
  },
}

/**
 * Dictionary of a locale.
 *
 * Every shipped locale is complete at the type level, so the runtime fallback
 * only guards a corrupt stored value that slipped past `isLocale()`.
 */
export function getTranslations(locale: Locale): TranslationDict {
  return TRANSLATIONS[locale] ?? TRANSLATIONS[FALLBACK_LOCALE]
}

