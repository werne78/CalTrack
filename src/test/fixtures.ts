import type {
  CachedFood,
  FoodEntry,
  MealTemplate,
  ProfileSettings,
  WeightEntry,
} from '../domain/types';
import type { RawOffProduct } from '../services/openFoodFacts';

export const SAMPLE_PROFILE: ProfileSettings = {
  id: 'default',
  dailyKcalTarget: 2200,
  dailyProteinTargetG: 160,
  startWeightKg: 84.5,
  unitSystem: 'metric',
  updatedAt: '2026-05-01T08:00:00.000Z',
};

export const SAMPLE_FOOD_ENTRIES: FoodEntry[] = [
  {
    id: 'fe-1',
    date: '2026-05-10',
    meal: 'breakfast',
    name: 'Magerquark',
    grams: 250,
    kcal: 168,
    proteinG: 30,
    carbsG: 10,
    fatG: 0.8,
    source: 'manual',
    createdAt: '2026-05-10T07:30:00.000Z',
  },
  {
    id: 'fe-2',
    date: '2026-05-10',
    meal: 'lunch',
    name: 'Hähnchenbrust mit Reis',
    grams: 350,
    kcal: 540,
    proteinG: 52.5,
    carbsG: 58,
    fatG: 8.2,
    source: 'off',
    offCode: '4000001',
    createdAt: '2026-05-10T12:15:00.000Z',
  },
];

export const SAMPLE_CACHED_FOOD: CachedFood = {
  id: 'off:4001234567890',
  name: 'Haferflocken zart',
  brand: 'Kölln',
  kcalPer100g: 372,
  proteinPer100g: 13.5,
  carbsPer100g: 58.7,
  fatPer100g: 7,
  isFavorite: true,
  lastUsedAt: '2026-05-10T07:00:00.000Z',
};

export const SAMPLE_TEMPLATE: MealTemplate = {
  id: 'tpl-1',
  name: 'Büro-Frühstück',
  meal: 'breakfast',
  items: [
    { name: 'Skyr Natur', grams: 250, kcal: 158, proteinG: 27.5, carbsG: 10, fatG: 0.5 },
    { name: 'Haferflocken', grams: 60, kcal: 223, proteinG: 8.1, carbsG: 35.2, fatG: 4.2 },
  ],
};

export const SAMPLE_WEIGHT_ENTRIES: WeightEntry[] = [
  { id: 'w-1', date: '2026-05-01', weightKg: 84.0 },
  { id: 'w-2', date: '2026-05-03', weightKg: 83.6 },
  { id: 'w-3', date: '2026-05-05', weightKg: 83.2 },
  { id: 'w-4', date: '2026-05-07', weightKg: 83.0 },
  { id: 'w-5', date: '2026-05-10', weightKg: 82.6, note: 'Morgens nüchtern' },
];

export const RAW_OFF_PRODUCTS: RawOffProduct[] = [
  {
    code: '4001234567890',
    product_name_de: 'Skyr Natur',
    brands: 'Arla, Arla Foods',
    nutriments: {
      'energy-kcal_100g': 63,
      proteins_100g: 11,
      carbohydrates_100g: 4,
      fat_100g: 0.2,
    },
  },
  {
    code: '99999999',
    product_name: 'Fehlerhaftes Öl',
    nutriments: {
      'energy-kcal_100g': 1200,
      proteins_100g: 0,
      fat_100g: 105,
    },
  },
];
