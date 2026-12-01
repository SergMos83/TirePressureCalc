import type {
  BikeType,
  CalculationInput,
  SurfaceType,
  TubeType,
  UserStorageSchema,
  WheelDiameter,
} from '@/types/calculator'

/**
 * Default values and select options for the tire pressure calculator.
 *
 * Pure module (see `.clinerules` §3): no React, no DOM, no Telegram SDK.
 */

/** Select option for a bike type. */
export const BIKE_TYPE_OPTIONS: { value: BikeType; label: string }[] = [
  { value: 'road', label: 'Шоссе' },
  { value: 'gravel', label: 'Грэвел' },
  { value: 'mtb', label: 'МТБ' },
  { value: 'city', label: 'Прогулочный / Городской' },
]

/** Select option for a riding surface. */
export const SURFACE_TYPE_OPTIONS: { value: SurfaceType; label: string }[] = [
  { value: 'dry_asphalt', label: 'Сухой асфальт' },
  { value: 'wet_asphalt', label: 'Мокрый асфальт' },
  { value: 'gravel', label: 'Грунт / Гравий' },
  { value: 'roots', label: 'Корни / Бездорожье' },
]

/** Select option for a tube type. */
export const TUBE_TYPE_OPTIONS: { value: TubeType; label: string }[] = [
  { value: 'tubes', label: 'Камеры' },
  { value: 'tubeless', label: 'Бескамерно' },
  { value: 'tubular', label: 'Шоссейные трубки' },
]

/** Select option for a wheel diameter. */
export const WHEEL_DIAMETER_OPTIONS: { value: WheelDiameter; label: string }[] = [
  { value: '700c', label: '700c (28")' },
  { value: '650b', label: '650b (27.5")' },
  { value: '29', label: '29"' },
  { value: '27.5', label: '27.5"' },
  { value: '26', label: '26"' },
]

/** Standard road preset shown on first launch. */
export const DEFAULT_INPUT: CalculationInput = {
  riderWeightKg: 75,
  gearWeightKg: 0,
  surface: 'dry_asphalt',
  bike: {
    bikeType: 'road',
    bikeWeightKg: 9,
    frontWheel: { diameter: '700c', tireWidthMm: 28, tubeType: 'tubes' },
    rearWheel: { diameter: '700c', tireWidthMm: 28, tubeType: 'tubes' },
  },
}

/** Initial shape of the persisted user profile (Telegram CloudStorage). */
export const DEFAULT_USER_STORAGE: UserStorageSchema = {
  version: 1,
  riderWeightKg: 75,
  preferredUnit: 'bar',
  savedBikes: [],
  lastSelectedBikeId: null,
}
