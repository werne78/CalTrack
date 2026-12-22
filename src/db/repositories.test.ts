import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CalTrackDatabase } from './db';
import { createRepositories } from './repositories';
import {
  SAMPLE_CACHED_FOOD,
  SAMPLE_FOOD_ENTRIES,
  SAMPLE_PROFILE,
  SAMPLE_TEMPLATE,
} from '../test/fixtures';

describe('IndexedDB repositories (fake-indexeddb)', () => {
  let testDb: CalTrackDatabase;
  let repos: ReturnType<typeof createRepositories>;

  beforeEach(() => {
    testDb = new CalTrackDatabase(`test-db-${Math.random().toString(36).slice(2)}`);
    repos = createRepositories(testDb);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('saves and reads ProfileSettings', async () => {
    const initial = await repos.profileRepo.get();
    expect(initial.dailyKcalTarget).toBe(2250);

    await repos.profileRepo.save({
      dailyKcalTarget: SAMPLE_PROFILE.dailyKcalTarget,
      dailyProteinTargetG: SAMPLE_PROFILE.dailyProteinTargetG,
      startWeightKg: SAMPLE_PROFILE.startWeightKg,
    });
    const updated = await repos.profileRepo.get();
    expect(updated.dailyKcalTarget).toBe(2200);
    expect(updated.startWeightKg).toBe(84.5);
  });

  it('adds, queries by date, updates, and deletes FoodEntries', async () => {
    const added = await repos.foodEntryRepo.add(SAMPLE_FOOD_ENTRIES[0]!);
    await repos.foodEntryRepo.add({
      ...SAMPLE_FOOD_ENTRIES[1]!,
      date: '2026-05-11',
    });

    const may10 = await repos.foodEntryRepo.listByDate('2026-05-10');
    expect(may10).toHaveLength(1);
    expect(may10[0]?.name).toBe('Magerquark');

    await repos.foodEntryRepo.update(added.id, { kcal: 200 });
    const afterUpdate = await repos.foodEntryRepo.listByDate('2026-05-10');
    expect(afterUpdate[0]?.kcal).toBe(200);

    await repos.foodEntryRepo.remove(added.id);
    expect(await repos.foodEntryRepo.listByDate('2026-05-10')).toHaveLength(0);
  });

  it('upserts CachedFood and toggles favorites', async () => {
    await repos.cachedFoodRepo.upsert({ ...SAMPLE_CACHED_FOOD, isFavorite: false });
    expect(await repos.cachedFoodRepo.listFavorites()).toHaveLength(0);

    await repos.cachedFoodRepo.toggleFavorite(SAMPLE_CACHED_FOOD.id);
    const favs = await repos.cachedFoodRepo.listFavorites();
    expect(favs).toHaveLength(1);
    expect(favs[0]?.name).toBe('Haferflocken zart');
  });

  it('applies a MealTemplate to a target date', async () => {
    await repos.mealTemplateRepo.add(SAMPLE_TEMPLATE);
    const created = await repos.mealTemplateRepo.applyToDate(SAMPLE_TEMPLATE.id, '2026-05-12');
    expect(created).toHaveLength(2);

    const entries = await repos.foodEntryRepo.listByDate('2026-05-12');
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.source === 'template')).toBe(true);
  });

  it('upserts WeightEntry per date and resets all local data', async () => {
    await repos.weightRepo.upsertByDate({ date: '2026-05-10', weightKg: 83.2 });
    await repos.weightRepo.upsertByDate({ date: '2026-05-10', weightKg: 82.9, note: 'korrigiert' });

    const weights = await repos.weightRepo.listAll();
    expect(weights).toHaveLength(1);
    expect(weights[0]?.weightKg).toBe(82.9);

    await repos.resetAllLocalData();
    expect(await repos.weightRepo.listAll()).toHaveLength(0);
    expect(await repos.foodEntryRepo.listAll()).toHaveLength(0);
  });
});
