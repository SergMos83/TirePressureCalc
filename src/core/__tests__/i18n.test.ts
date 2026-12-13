import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { calculateTirePressure } from '@/core/calculator'
import {
  DEFAULT_INPUT,
  getBikeTypeGroups,
  getBikeTypeOptions,
  getCasingTypeOptions,
  getLuggageDistributionOptions,
  getMtbSuspensionOptions,
  getRidePriorityShortOptions,
  getSurfaceTypeOptions,
  getTubeTypeOptions,
  getWheelDiameterOptions,
} from '@/core/defaults'
import {
  DEFAULT_LOCALE,
  FALLBACK_LOCALE,
  LOCALE_OPTIONS,
  TRANSLATIONS,
  getDefaultPressureUnitForLocale,
  getTranslations,
  isLocale,
  resolveLocale,
  type Locale,
  type TranslationDict,
} from '@/core/i18n'
import { CALCULATION_SIGNATURE, formatCalculationSummary } from '@/core/shareSummary'
import type { PressureUnit } from '@/types/calculator'

/**
 * Tests for the multi-language layer (`@/core/i18n`).
 *
 * They cover the three things a shipping release depends on: the language-code
 * resolution of Telegram profiles, the locale-based default pressure unit and —
 * the important one — that every one of the nine dictionaries is complete, so a
 * half-translated locale cannot slip through.
 */

const LOCALES: readonly Locale[] = LOCALE_OPTIONS.map((option) => option.value)

/** Record-valued members of a dictionary: compared key by key across locales. */
const RECORD_KEYS = [
  'bikeTypes',
  'bikeTypeGroups',
  'surfaces',
  'tubeTypes',
  'wheelDiameters',
  'luggage',
  'luggageShort',
  'mtbSuspension',
  'rimTypes',
  'rimMaterials',
  'casings',
  'ridePriorities',
  'ridePrioritiesShort',
  'calculatorModes',
  'tireWidthUnits',
] as const satisfies readonly (keyof TranslationDict)[]

type RecordKey = (typeof RECORD_KEYS)[number]

function recordOf(dict: TranslationDict, key: RecordKey): Record<string, string> {
  return dict[key]
}

describe('locale resolution', () => {
  test('matches the lowercase prefix of a Telegram language code', () => {
    assert.equal(resolveLocale('ru'), 'ru')
    assert.equal(resolveLocale('RU'), 'ru')
    assert.equal(resolveLocale('ru-RU'), 'ru')
    assert.equal(resolveLocale('de-AT'), 'de')
    assert.equal(resolveLocale('fr-CA'), 'fr')
    assert.equal(resolveLocale('es-419'), 'es')
    assert.equal(resolveLocale('it-CH'), 'it')
    assert.equal(resolveLocale('zh-hans'), 'zh')
    assert.equal(resolveLocale('zh_CN'), 'zh')
    assert.equal(resolveLocale('ja'), 'ja')
    assert.equal(resolveLocale('ko-KR'), 'ko')
    assert.equal(resolveLocale('en-US'), 'en')
  })

  test('falls back to English for missing and unknown codes', () => {
    for (const code of [undefined, null, '', '   ', 'xx', 'xx-YY', 'klingon']) {
      assert.equal(resolveLocale(code), 'en', String(code))
    }
    assert.equal(FALLBACK_LOCALE, 'en')
    assert.equal(DEFAULT_LOCALE, 'ru')
  })

  test('narrows stored values with isLocale', () => {
    assert.equal(isLocale('zh'), true)
    assert.equal(isLocale('ru-RU'), false)
    assert.equal(isLocale('de'), true)
    assert.equal(isLocale(undefined), false)
    assert.equal(isLocale(42), false)
  })
})

describe('default pressure unit', () => {
  test('metric cycling markets start in bar', () => {
    const barLocales: readonly Locale[] = ['ru', 'de', 'fr', 'es', 'it']
    for (const locale of barLocales) {
      assert.equal(getDefaultPressureUnitForLocale(locale), 'bar', locale)
    }
  })

  test('English-speaking and CJK markets start in psi', () => {
    const psiLocales: readonly Locale[] = ['en', 'zh', 'ja', 'ko']
    for (const locale of psiLocales) {
      assert.equal(getDefaultPressureUnitForLocale(locale), 'psi', locale)
    }
  })

  test('every locale answers with a supported unit', () => {
    const supported: readonly PressureUnit[] = ['bar', 'psi']
    for (const locale of LOCALES) {
      assert.ok(supported.includes(getDefaultPressureUnitForLocale(locale)), locale)
    }
  })
})

describe('translation dictionaries', () => {
  test('all nine locales are present', () => {
    assert.equal(LOCALES.length, 9)
    assert.deepEqual(LOCALES, ['ru', 'en', 'de', 'fr', 'es', 'it', 'zh', 'ja', 'ko'])
    assert.deepEqual(Object.keys(TRANSLATIONS).sort(), [...LOCALES].sort())
  })

  test('every locale has exactly the keys of the reference dictionary', () => {
    const referenceKeys = Object.keys(TRANSLATIONS.ru).sort()
    for (const locale of LOCALES) {
      assert.deepEqual(Object.keys(TRANSLATIONS[locale]).sort(), referenceKeys, locale)
    }
  })

  test('no string is empty and every label record matches the domain keys', () => {
    for (const locale of LOCALES) {
      const dict = getTranslations(locale)
      for (const [key, value] of Object.entries(dict)) {
        if (typeof value === 'string') {
          assert.ok(value.trim() !== '', `${locale}.${key} is empty`)
          continue
        }
        if (typeof value === 'function') {
          // Every template must interpolate the sample arguments without throwing.
          const rendered = value('A', 'B', 'C', true)
          assert.equal(typeof rendered, 'string', `${locale}.${key}`)
          assert.ok(rendered.trim() !== '', `${locale}.${key} renders nothing`)
          continue
        }
        if (typeof value === 'object' && value !== null) {
          // Label records are compared key by key further down.
          continue
        }
        assert.fail(`${locale}.${key} is neither a string, a template nor a record`)
      }

      for (const key of RECORD_KEYS) {
        const expected = Object.keys(recordOf(getTranslations('ru'), key)).sort()
        const actual = Object.keys(recordOf(dict, key)).sort()
        assert.deepEqual(actual, expected, `${locale}.${key}`)
        for (const label of Object.values(recordOf(dict, key))) {
          assert.ok(label.trim() !== '', `${locale}.${key} has an empty label`)
        }
      }
    }
  })

  test('the domain records keep their size (17 disciplines, 7 surfaces, 9 wheels)', () => {
    const dict = getTranslations('en')
    assert.equal(Object.keys(dict.bikeTypes).length, 17)
    assert.equal(Object.keys(dict.surfaces).length, 7)
    assert.equal(Object.keys(dict.wheelDiameters).length, 9)
    assert.equal(Object.keys(dict.tubeTypes).length, 4)
    assert.equal(Object.keys(dict.casings).length, 3)
    assert.equal(Object.keys(dict.ridePriorities).length, 3)
  })

  test('the dictionaries actually differ (nothing was left in Russian)', () => {
    assert.notEqual(getTranslations('en').appTitle, TRANSLATIONS.ru.appTitle)
    assert.notEqual(
      getTranslations('de').surfaces.dry_asphalt,
      TRANSLATIONS.ru.surfaces.dry_asphalt,
    )
    assert.equal(getTranslations('ja').bikeTypes.road, 'ロード')
    assert.equal(getTranslations('ko').tubeTypes.tubeless, '튜블리스')
  })
})

describe('localized option builders', () => {
  test('surfaces, groups and tube types follow the locale', () => {
    assert.equal(getSurfaceTypeOptions('de')[0]?.label, 'Trockener Asphalt')
    assert.equal(getSurfaceTypeOptions()[0]?.label, 'Сухой асфальт')
    assert.equal(getBikeTypeGroups('ja')[0]?.label, 'ロードとトラック')
    assert.equal(getTubeTypeOptions('en')[0]?.label, 'Inner tubes')
    assert.equal(getWheelDiameterOptions('zh')[2]?.label, '32" (686 mm)')
    assert.equal(getMtbSuspensionOptions('fr')[1]?.label, 'Tout-suspendu')
    assert.equal(getCasingTypeOptions()[0]?.label.includes('TPI'), true)
    assert.equal(getRidePriorityShortOptions('it')[2]?.label, 'Velocità')
    assert.ok(getLuggageDistributionOptions('es')[0]?.label !== undefined)
  })

  test('Basic mode still offers the five core disciplines', () => {
    for (const locale of LOCALES) {
      assert.equal(getBikeTypeOptions(false, undefined, locale).length, 5, locale)
      assert.equal(getBikeTypeOptions(true, undefined, locale).length, 17, locale)
    }
  })
})

describe('localized share digest', () => {
  test('the default digest stays Russian and ends with the signature', () => {
    const result = calculateTirePressure(DEFAULT_INPUT)
    const summary = formatCalculationSummary(DEFAULT_INPUT, result)

    assert.ok(summary.startsWith('🚴‍♂️ Расчёт давления: Шоссе'), summary)
    assert.ok(summary.endsWith(CALCULATION_SIGNATURE), summary)
  })

  test('an explicit locale translates every line', () => {
    const result = calculateTirePressure(DEFAULT_INPUT)
    const english = formatCalculationSummary(DEFAULT_INPUT, result, 'mm', 'en')
    const german = formatCalculationSummary(DEFAULT_INPUT, result, 'mm', 'de')

    assert.ok(english.startsWith('🚴‍♂️ Tire pressure: Road'), english)
    assert.ok(english.includes('🛞 Tires:'), english)
    assert.ok(english.endsWith('Calculated with @BikeTPCbot'), english)
    assert.ok(!english.includes('Покрышки'), english)

    assert.ok(german.startsWith('🚴‍♂️ Reifendruck: Rennrad'), german)
    assert.ok(german.endsWith('Berechnet mit @BikeTPCbot'), german)
  })

  test('every locale produces a non-empty digest with its own signature', () => {
    const result = calculateTirePressure(DEFAULT_INPUT)
    for (const locale of LOCALES) {
      const summary = formatCalculationSummary(DEFAULT_INPUT, result, 'mm', locale)
      assert.ok(summary.includes('\n'), `${locale}: multi-line`)
      assert.ok(summary.endsWith(getTranslations(locale).shareSignature), `${locale}: signature`)
    }
  })
})
