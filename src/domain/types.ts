export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type FoodSource = 'manual' | 'cache' | 'off' | 'template' | 'ai';

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';

export type BiologicalSex = 'male' | 'female' | 'diverse';

export interface ProfileSettings {
  id: 'default';
  dailyKcalTarget: number;
  dailyProteinTargetG: number;
  dailyCarbsTargetG?: number;
  dailyFatTargetG?: number;
  startWeightKg?: number;
  sex?: BiologicalSex;
  heightCm?: number;
  ageYears?: number;
  activityLevel?: ActivityLevel;
  unitSystem: 'metric';
  updatedAt: string;
}

export interface FoodEntry {
  id: string;
  date: string; // YYYY-MM-DD (local timezone)
  meal: MealType;
  name: string;
  grams: number;
  kcal: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
  source: FoodSource;
  offCode?: string;
  createdAt: string;
}

export interface CachedFood {
  id: string; // e.g. off:<code> or local:<hash>
  name: string;
  brand?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  isFavorite: boolean;
  lastUsedAt: string;
}

export interface MealTemplateItem {
  name: string;
  grams: number;
  kcal: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
}

export interface MealTemplate {
  id: string;
  name: string;
  meal: MealType;
  items: MealTemplateItem[];
}

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  note?: string;
}

export interface DailyTotals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  entryCount: number;
}

export interface DailyBudget {
  remainingKcal: number;
  remainingProteinG: number;
  kcalPercent: number;
  proteinPercent: number;
  isOverKcal: boolean;
}

export interface WeightTrendPoint extends WeightEntry {
  rollingAvg7d: number;
}

export interface BackupSnapshot {
  app: 'CalTrack Local';
  schemaVersion: number;
  exportedAt: string;
  data: {
    profileSettings: ProfileSettings[];
    foodEntries: FoodEntry[];
    cachedFoods: CachedFood[];
    mealTemplates: MealTemplate[];
    weightEntries: WeightEntry[];
  };
}

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snacks',
};

export const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const DEFAULT_PROFILE_SETTINGS: ProfileSettings = {
  id: 'default',
  dailyKcalTarget: 2250,
  dailyProteinTargetG: 165,
  unitSystem: 'metric',
  updatedAt: new Date(0).toISOString(),
};
