import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  exportBackupJson,
  exportFoodEntriesCsv,
  exportWeightEntriesCsv,
  importBackupJson,
  validateBackupSnapshot,
} from './backup';
import { CalTrackDatabase } from './db';
import { createRepositories } from './repositories';
import {
  SAMPLE_CACHED_FOOD,
  SAMPLE_FOOD_ENTRIES,
  SAMPLE_PROFILE,
  SAMPLE_TEMPLATE,
  SAMPLE_WEIGHT_ENTRIES,
} from '../test/fixtures';

describe('backup & restore', () => {
  let testDb: CalTrackDatabase;
  let repos: ReturnType<typeof createRepositories>;

  beforeEach(() => {
    testDb = new CalTrackDatabase(`backup-db-${Math.random().toString(36).slice(2)}`);
    repos = createRepositories(testDb);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('exports a complete snapshot and restores it losslessly after full reset', async () => {
    await repos.profileRepo.save({
      dailyKcalTarget: SAMPLE_PROFILE.dailyKcalTarget,
      dailyProteinTargetG: SAMPLE_PROFILE.dailyProteinTargetG,
      startWeightKg: SAMPLE_PROFILE.startWeightKg,
    });
    for (const fe of SAMPLE_FOOD_ENTRIES) await repos.foodEntryRepo.add(fe);
    await repos.cachedFoodRepo.upsert(SAMPLE_CACHED_FOOD);
    await repos.mealTemplateRepo.add(SAMPLE_TEMPLATE);
    for (const w of SAMPLE_WEIGHT_ENTRIES) {
      await repos.weightRepo.upsertByDate({ date: w.date, weightKg: w.weightKg, note: w.note });
    }

    const snapshot = await exportBackupJson(testDb);
    expect(snapshot.app).toBe('CalTrack Local');
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.data.foodEntries).toHaveLength(2);
    expect(snapshot.data.weightEntries).toHaveLength(5);

    await repos.resetAllLocalData();
    expect(await repos.foodEntryRepo.listAll()).toHaveLength(0);

    const summary = await importBackupJson(snapshot, 'replace', testDb);
    expect(summary.foodEntries).toBe(2);
    expect(summary.weightEntries).toBe(5);
    expect(summary.mealTemplates).toBe(1);

    const restoredEntries = await repos.foodEntryRepo.listAll();
    expect(restoredEntries).toHaveLength(2);
    expect(restoredEntries[0]?.name).toBe('Magerquark');
  });

  it('merges data cleanly without deleting existing records in merge mode', async () => {
    await repos.foodEntryRepo.add(SAMPLE_FOOD_ENTRIES[0]!);
    const snapshot = await exportBackupJson(testDb);

    await repos.foodEntryRepo.add(SAMPLE_FOOD_ENTRIES[1]!);
    await importBackupJson(snapshot, 'merge', testDb);

    expect(await repos.foodEntryRepo.listAll()).toHaveLength(2);
  });

  it('rejects malformed backup JSON with clear validation error', () => {
    expect(() => validateBackupSnapshot({ app: 'WrongApp', schemaVersion: 1 })).toThrow(
      /Ungültiges Backup-Format/,
    );
    expect(() =>
      validateBackupSnapshot({
        app: 'CalTrack Local',
        schemaVersion: 99,
        exportedAt: new Date().toISOString(),
        data: {},
      }),
    ).toThrow(/Ungültiges Backup-Format/);
  });

  it('exports valid CSV for food entries and weight entries', () => {
    const foodCsv = exportFoodEntriesCsv(SAMPLE_FOOD_ENTRIES);
    const foodLines = foodCsv.split('\n');
    expect(foodLines[0]).toBe('date,meal,name,grams,kcal,protein_g,carbs_g,fat_g,source,off_code');
    expect(foodLines).toHaveLength(3);
    expect(foodLines[1]).toContain('Magerquark');

    const weightCsv = exportWeightEntriesCsv(SAMPLE_WEIGHT_ENTRIES);
    const weightLines = weightCsv.split('\n');
    expect(weightLines[0]).toBe('date,weight_kg,note');
    expect(weightLines).toHaveLength(6);
    expect(weightLines[5]).toContain('Morgens nüchtern');
  });
});
