import type {
  ActivityLevel,
  BiologicalSex,
  DailyBudget,
  DailyTotals,
  FoodEntry,
  ProfileSettings,
  WeightEntry,
  WeightTrendPoint,
} from './types';

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Formats a Date into YYYY-MM-DD in the user's local timezone.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD string safely into a local-midnight Date object.
 */
export function parseLocalDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays in local calendar days.
 */
export function shiftDateString(dateStr: string, deltaDays: number): string {
  const dt = parseLocalDateString(dateStr);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateString(dt);
}

/**
 * Formats YYYY-MM-DD into a human-friendly German date label (e.g. "Heute", "Gestern", or "Mo., 22. Dez.").
 */
export function formatGermanDateLabel(dateStr: string, todayStr: string = getLocalDateString()): string {
  if (dateStr === todayStr) return 'Heute';
  if (dateStr === shiftDateString(todayStr, -1)) return 'Gestern';
  if (dateStr === shiftDateString(todayStr, 1)) return 'Morgen';
  const dt = parseLocalDateString(dateStr);
  return dt.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}

export interface Per100gNutrients {
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g?: number;
  fatPer100g?: number;
}

export interface ScaledNutrients {
  kcal: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
}

/**
 * Scales per-100g nutrition values by a given gram amount.
 */
export function scaleNutrientsByGrams(per100g: Per100gNutrients, grams: number): ScaledNutrients {
  const safeGrams = Math.max(0, Number.isFinite(grams) ? grams : 0);
  const factor = safeGrams / 100;
  return {
    kcal: Math.round(per100g.kcalPer100g * factor),
    proteinG: round1(per100g.proteinPer100g * factor),
    carbsG: per100g.carbsPer100g !== undefined ? round1(per100g.carbsPer100g * factor) : undefined,
    fatG: per100g.fatPer100g !== undefined ? round1(per100g.fatPer100g * factor) : undefined,
  };
}

/**
 * Aggregates calories and macros across a list of food entries.
 */
export function calculateDailyTotals(entries: readonly FoodEntry[]): DailyTotals {
  let kcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;

  for (const entry of entries) {
    kcal += entry.kcal;
    proteinG += entry.proteinG;
    carbsG += entry.carbsG ?? 0;
    fatG += entry.fatG ?? 0;
  }

  return {
    kcal: Math.round(kcal),
    proteinG: round1(proteinG),
    carbsG: round1(carbsG),
    fatG: round1(fatG),
    entryCount: entries.length,
  };
}

/**
 * Calculates remaining calories/protein and percentage progress against profile targets.
 */
export function calculateDailyBudget(
  totals: DailyTotals,
  settings: Pick<ProfileSettings, 'dailyKcalTarget' | 'dailyProteinTargetG'>,
): DailyBudget {
  const kcalTarget = Math.max(1, settings.dailyKcalTarget);
  const proteinTarget = Math.max(1, settings.dailyProteinTargetG);

  const remainingKcal = Math.round(kcalTarget - totals.kcal);
  const remainingProteinG = round1(proteinTarget - totals.proteinG);

  return {
    remainingKcal,
    remainingProteinG,
    kcalPercent: Math.round((totals.kcal / kcalTarget) * 100),
    proteinPercent: Math.round((totals.proteinG / proteinTarget) * 100),
    isOverKcal: remainingKcal < 0,
  };
}

/**
 * Computes a 7-day calendar rolling average (window [date - (windowDays - 1), date])
 * for weight entries sorted chronologically ascending.
 */
export function calculateWeightTrend(
  entries: readonly WeightEntry[],
  windowDays: number = 7,
): WeightTrendPoint[] {
  if (entries.length === 0) return [];

  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const msPerDay = 24 * 60 * 60 * 1000;
  const maxSpanMs = (Math.max(1, windowDays) - 1) * msPerDay;

  const timestamps = sorted.map((e) => parseLocalDateString(e.date).getTime());

  return sorted.map((entry, idx) => {
    const currentTs = timestamps[idx]!;
    let sum = 0;
    let count = 0;

    for (let j = idx; j >= 0; j--) {
      if (currentTs - timestamps[j]! <= maxSpanMs + 1000) {
        sum += sorted[j]!.weightKg;
        count += 1;
      } else {
        break;
      }
    }

    return {
      ...entry,
      rollingAvg7d: round2(sum / Math.max(1, count)),
    };
  });
}

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
};

/**
 * Local-only Mifflin-St Jeor TDEE estimation helper (never sent anywhere).
 */
export function estimateDailyKcalSuggestion(params: {
  sex: BiologicalSex;
  weightKg: number;
  heightCm: number;
  ageYears: number;
  activityLevel: ActivityLevel;
}): { maintenanceKcal: number; deficitKcal: number; proteinTargetG: number } {
  const { sex, weightKg, heightCm, ageYears, activityLevel } = params;
  const sexOffset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexOffset;
  const maintenanceKcal = Math.max(1200, Math.round(bmr * ACTIVITY_MULTIPLIERS[activityLevel]));
  const deficitKcal = Math.max(1200, maintenanceKcal - 400);
  const proteinTargetG = Math.max(60, Math.round(weightKg * 1.8));
  return { maintenanceKcal, deficitKcal, proteinTargetG };
}
