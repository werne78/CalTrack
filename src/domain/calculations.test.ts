import { describe, expect, it } from 'vitest';
import {
  calculateDailyBudget,
  calculateDailyTotals,
  calculateWeightTrend,
  estimateDailyKcalSuggestion,
  scaleNutrientsByGrams,
  shiftDateString,
} from './calculations';
import { SAMPLE_FOOD_ENTRIES, SAMPLE_PROFILE, SAMPLE_WEIGHT_ENTRIES } from '../test/fixtures';

describe('calculations', () => {
  it('scales per-100g nutrients accurately by grams', () => {
    const scaled = scaleNutrientsByGrams(
      { kcalPer100g: 372, proteinPer100g: 13.5, carbsPer100g: 58.7, fatPer100g: 7 },
      60,
    );
    expect(scaled).toEqual({
      kcal: 223,
      proteinG: 8.1,
      carbsG: 35.2,
      fatG: 4.2,
    });
  });

  it('handles negative or zero grams safely', () => {
    const scaled = scaleNutrientsByGrams({ kcalPer100g: 200, proteinPer100g: 20 }, -50);
    expect(scaled.kcal).toBe(0);
    expect(scaled.proteinG).toBe(0);
  });

  it('aggregates daily totals and computes remaining budget', () => {
    const totals = calculateDailyTotals(SAMPLE_FOOD_ENTRIES);
    expect(totals).toEqual({
      kcal: 708,
      proteinG: 82.5,
      carbsG: 68,
      fatG: 9,
      entryCount: 2,
    });

    const budget = calculateDailyBudget(totals, SAMPLE_PROFILE);
    expect(budget.remainingKcal).toBe(1492);
    expect(budget.remainingProteinG).toBe(77.5);
    expect(budget.isOverKcal).toBe(false);
    expect(budget.kcalPercent).toBe(32);
  });

  it('flags over-budget calories correctly', () => {
    const budget = calculateDailyBudget(
      { kcal: 2500, proteinG: 170, carbsG: 200, fatG: 80, entryCount: 4 },
      SAMPLE_PROFILE,
    );
    expect(budget.isOverKcal).toBe(true);
    expect(budget.remainingKcal).toBe(-300);
  });

  it('calculates 7-day rolling weight average across calendar window', () => {
    const trend = calculateWeightTrend(SAMPLE_WEIGHT_ENTRIES, 7);
    expect(trend).toHaveLength(5);
    expect(trend[0]?.rollingAvg7d).toBe(84);
    expect(trend[3]?.rollingAvg7d).toBe(83.45);
    expect(trend[4]?.rollingAvg7d).toBe(82.93);
  });

  it('shifts YYYY-MM-DD strings across month boundaries', () => {
    expect(shiftDateString('2026-05-01', -1)).toBe('2026-04-30');
    expect(shiftDateString('2026-05-31', 1)).toBe('2026-06-01');
  });

  it('estimates plausible daily calorie and protein suggestions locally', () => {
    const res = estimateDailyKcalSuggestion({
      sex: 'male',
      weightKg: 82,
      heightCm: 180,
      ageYears: 32,
      activityLevel: 'light',
    });
    expect(res.maintenanceKcal).toBeGreaterThan(2000);
    expect(res.deficitKcal).toBe(res.maintenanceKcal - 400);
    expect(res.proteinTargetG).toBe(Math.round(82 * 1.8));
  });
});
