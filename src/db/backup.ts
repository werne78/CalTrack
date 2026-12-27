import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, db, type CalTrackDatabase } from './db';
import type { BackupSnapshot, FoodEntry, WeightEntry } from '../domain/types';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const mealTypeSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
const foodSourceSchema = z.enum(['manual', 'cache', 'off', 'template', 'ai']);

const profileSettingsSchema = z.object({
  id: z.literal('default'),
  dailyKcalTarget: z.number().finite().positive().max(20000),
  dailyProteinTargetG: z.number().finite().positive().max(1000),
  dailyCarbsTargetG: z.number().finite().nonnegative().max(2000).optional(),
  dailyFatTargetG: z.number().finite().nonnegative().max(1000).optional(),
  startWeightKg: z.number().finite().positive().max(500).optional(),
  sex: z.enum(['male', 'female', 'diverse']).optional(),
  heightCm: z.number().finite().positive().max(300).optional(),
  ageYears: z.number().finite().positive().max(130).optional(),
  activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active']).optional(),
  unitSystem: z.literal('metric'),
  updatedAt: z.string().min(1),
});

const foodEntrySchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(isoDateRegex),
  meal: mealTypeSchema,
  name: z.string().min(1).max(200),
  grams: z.number().finite().nonnegative().max(50000),
  kcal: z.number().finite().nonnegative().max(50000),
  proteinG: z.number().finite().nonnegative().max(5000),
  carbsG: z.number().finite().nonnegative().max(5000).optional(),
  fatG: z.number().finite().nonnegative().max(5000).optional(),
  source: foodSourceSchema,
  offCode: z.string().optional(),
  createdAt: z.string().min(1),
});

const cachedFoodSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  brand: z.string().max(200).optional(),
  kcalPer100g: z.number().finite().nonnegative().max(1500),
  proteinPer100g: z.number().finite().nonnegative().max(100),
  carbsPer100g: z.number().finite().nonnegative().max(100).optional(),
  fatPer100g: z.number().finite().nonnegative().max(100).optional(),
  isFavorite: z.boolean(),
  lastUsedAt: z.string().min(1),
});

const mealTemplateItemSchema = z.object({
  name: z.string().min(1).max(200),
  grams: z.number().finite().nonnegative().max(50000),
  kcal: z.number().finite().nonnegative().max(50000),
  proteinG: z.number().finite().nonnegative().max(5000),
  carbsG: z.number().finite().nonnegative().max(5000).optional(),
  fatG: z.number().finite().nonnegative().max(5000).optional(),
});

const mealTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  meal: mealTypeSchema,
  items: z.array(mealTemplateItemSchema),
});

const weightEntrySchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(isoDateRegex),
  weightKg: z.number().finite().positive().max(500),
  note: z.string().max(500).optional(),
});

export const backupSnapshotSchema = z.object({
  app: z.literal('CalTrack Local'),
  schemaVersion: z.number().int().min(1).max(CURRENT_SCHEMA_VERSION),
  exportedAt: z.string().min(1),
  data: z.object({
    profileSettings: z.array(profileSettingsSchema),
    foodEntries: z.array(foodEntrySchema),
    cachedFoods: z.array(cachedFoodSchema),
    mealTemplates: z.array(mealTemplateSchema),
    weightEntries: z.array(weightEntrySchema),
  }),
});

export interface ImportSummary {
  mode: 'merge' | 'replace';
  profileSettings: number;
  foodEntries: number;
  cachedFoods: number;
  mealTemplates: number;
  weightEntries: number;
}

export async function exportBackupJson(database: CalTrackDatabase = db): Promise<BackupSnapshot> {
  const [profileSettings, foodEntries, cachedFoods, mealTemplates, weightEntries] =
    await Promise.all([
      database.profileSettings.toArray(),
      database.foodEntries.toArray(),
      database.cachedFoods.toArray(),
      database.mealTemplates.toArray(),
      database.weightEntries.toArray(),
    ]);

  return {
    app: 'CalTrack Local',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      profileSettings,
      foodEntries,
      cachedFoods,
      mealTemplates,
      weightEntries,
    },
  };
}

export function validateBackupSnapshot(raw: unknown): BackupSnapshot {
  const parsed = backupSnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const path = firstIssue ? firstIssue.path.join('.') : 'root';
    throw new Error(`Ungültiges Backup-Format (${path}: ${firstIssue?.message ?? 'Validierung fehlgeschlagen'})`);
  }
  return parsed.data;
}

export async function importBackupJson(
  raw: unknown,
  mode: 'merge' | 'replace',
  database: CalTrackDatabase = db,
): Promise<ImportSummary> {
  const snapshot = validateBackupSnapshot(raw);

  await database.transaction(
    'rw',
    [
      database.profileSettings,
      database.foodEntries,
      database.cachedFoods,
      database.mealTemplates,
      database.weightEntries,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          database.profileSettings.clear(),
          database.foodEntries.clear(),
          database.cachedFoods.clear(),
          database.mealTemplates.clear(),
          database.weightEntries.clear(),
        ]);
      }

      if (snapshot.data.profileSettings.length > 0) {
        await database.profileSettings.bulkPut(snapshot.data.profileSettings);
      }
      if (snapshot.data.foodEntries.length > 0) {
        await database.foodEntries.bulkPut(snapshot.data.foodEntries);
      }
      if (snapshot.data.cachedFoods.length > 0) {
        await database.cachedFoods.bulkPut(snapshot.data.cachedFoods);
      }
      if (snapshot.data.mealTemplates.length > 0) {
        await database.mealTemplates.bulkPut(snapshot.data.mealTemplates);
      }
      if (snapshot.data.weightEntries.length > 0) {
        for (const w of snapshot.data.weightEntries) {
          const existingByDate = await database.weightEntries.where('date').equals(w.date).first();
          if (existingByDate && existingByDate.id !== w.id) {
            await database.weightEntries.delete(existingByDate.id);
          }
          await database.weightEntries.put(w);
        }
      }
    },
  );

  return {
    mode,
    profileSettings: snapshot.data.profileSettings.length,
    foodEntries: snapshot.data.foodEntries.length,
    cachedFoods: snapshot.data.cachedFoods.length,
    mealTemplates: snapshot.data.mealTemplates.length,
    weightEntries: snapshot.data.weightEntries.length,
  };
}

function escapeCsvCell(value: string | number | undefined): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFoodEntriesCsv(entries: readonly FoodEntry[]): string {
  const header = [
    'date',
    'meal',
    'name',
    'grams',
    'kcal',
    'protein_g',
    'carbs_g',
    'fat_g',
    'source',
    'off_code',
  ];
  const sorted = [...entries].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );
  const rows = sorted.map((e) =>
    [
      e.date,
      e.meal,
      e.name,
      e.grams,
      e.kcal,
      e.proteinG,
      e.carbsG,
      e.fatG,
      e.source,
      e.offCode,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

export function exportWeightEntriesCsv(entries: readonly WeightEntry[]): string {
  const header = ['date', 'weight_kg', 'note'];
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const rows = sorted.map((e) => [e.date, e.weightKg, e.note].map(escapeCsvCell).join(','));
  return [header.join(','), ...rows].join('\n');
}
