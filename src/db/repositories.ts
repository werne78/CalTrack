import { db, type CalTrackDatabase } from './db';
import {
  DEFAULT_PROFILE_SETTINGS,
  type CachedFood,
  type FoodEntry,
  type MealTemplate,
  type ProfileSettings,
  type WeightEntry,
} from '../domain/types';

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createRepositories(database: CalTrackDatabase = db) {
  const profileRepo = {
    async get(): Promise<ProfileSettings> {
      const existing = await database.profileSettings.get('default');
      return existing ?? { ...DEFAULT_PROFILE_SETTINGS };
    },

    async save(partial: Omit<ProfileSettings, 'id' | 'unitSystem' | 'updatedAt'>): Promise<ProfileSettings> {
      const next: ProfileSettings = {
        ...partial,
        id: 'default',
        unitSystem: 'metric',
        updatedAt: new Date().toISOString(),
      };
      await database.profileSettings.put(next);
      return next;
    },
  };

  const foodEntryRepo = {
    async listByDate(date: string): Promise<FoodEntry[]> {
      const rows = await database.foodEntries.where('date').equals(date).toArray();
      return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },

    async listAll(): Promise<FoodEntry[]> {
      const rows = await database.foodEntries.toArray();
      return rows.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    },

    async add(input: Omit<FoodEntry, 'id' | 'createdAt'> & { id?: string; createdAt?: string }): Promise<FoodEntry> {
      const entry: FoodEntry = {
        ...input,
        id: input.id ?? createId(),
        createdAt: input.createdAt ?? new Date().toISOString(),
      };
      await database.foodEntries.put(entry);
      return entry;
    },

    async update(id: string, patch: Partial<Omit<FoodEntry, 'id'>>): Promise<void> {
      await database.foodEntries.update(id, patch);
    },

    async remove(id: string): Promise<void> {
      await database.foodEntries.delete(id);
    },
  };

  const cachedFoodRepo = {
    async listRecent(limit: number = 50): Promise<CachedFood[]> {
      return database.cachedFoods.orderBy('lastUsedAt').reverse().limit(limit).toArray();
    },

    async listFavorites(): Promise<CachedFood[]> {
      const all = await database.cachedFoods.toArray();
      return all
        .filter((f) => f.isFavorite)
        .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
    },

    async upsert(food: Omit<CachedFood, 'lastUsedAt'> & { lastUsedAt?: string }): Promise<CachedFood> {
      const existing = await database.cachedFoods.get(food.id);
      const record: CachedFood = {
        ...food,
        isFavorite: existing ? existing.isFavorite || food.isFavorite : food.isFavorite,
        lastUsedAt: food.lastUsedAt ?? new Date().toISOString(),
      };
      await database.cachedFoods.put(record);
      return record;
    },

    async toggleFavorite(id: string): Promise<boolean> {
      const existing = await database.cachedFoods.get(id);
      if (!existing) return false;
      const nextFav = !existing.isFavorite;
      await database.cachedFoods.update(id, { isFavorite: nextFav });
      return nextFav;
    },

    async remove(id: string): Promise<void> {
      await database.cachedFoods.delete(id);
    },
  };

  const mealTemplateRepo = {
    async listAll(): Promise<MealTemplate[]> {
      const rows = await database.mealTemplates.toArray();
      return rows.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    },

    async add(input: Omit<MealTemplate, 'id'> & { id?: string }): Promise<MealTemplate> {
      const tpl: MealTemplate = {
        ...input,
        id: input.id ?? createId(),
      };
      await database.mealTemplates.put(tpl);
      return tpl;
    },

    async remove(id: string): Promise<void> {
      await database.mealTemplates.delete(id);
    },

    async applyToDate(templateId: string, date: string): Promise<FoodEntry[]> {
      const tpl = await database.mealTemplates.get(templateId);
      if (!tpl) return [];
      const created: FoodEntry[] = [];
      await database.transaction('rw', database.foodEntries, async () => {
        for (const item of tpl.items) {
          const entry: FoodEntry = {
            id: createId(),
            date,
            meal: tpl.meal,
            name: item.name,
            grams: item.grams,
            kcal: item.kcal,
            proteinG: item.proteinG,
            carbsG: item.carbsG,
            fatG: item.fatG,
            source: 'template',
            createdAt: new Date().toISOString(),
          };
          await database.foodEntries.put(entry);
          created.push(entry);
        }
      });
      return created;
    },
  };

  const weightRepo = {
    async listAll(): Promise<WeightEntry[]> {
      const rows = await database.weightEntries.orderBy('date').toArray();
      return rows;
    },

    async upsertByDate(input: { date: string; weightKg: number; note?: string }): Promise<WeightEntry> {
      const existing = await database.weightEntries.where('date').equals(input.date).first();
      const entry: WeightEntry = {
        id: existing?.id ?? createId(),
        date: input.date,
        weightKg: input.weightKg,
        note: input.note?.trim() ? input.note.trim() : undefined,
      };
      await database.weightEntries.put(entry);
      return entry;
    },

    async remove(id: string): Promise<void> {
      await database.weightEntries.delete(id);
    },
  };

  async function resetAllLocalData(): Promise<void> {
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
        await Promise.all([
          database.profileSettings.clear(),
          database.foodEntries.clear(),
          database.cachedFoods.clear(),
          database.mealTemplates.clear(),
          database.weightEntries.clear(),
        ]);
      },
    );
  }

  return {
    profileRepo,
    foodEntryRepo,
    cachedFoodRepo,
    mealTemplateRepo,
    weightRepo,
    resetAllLocalData,
  };
}

export const {
  profileRepo,
  foodEntryRepo,
  cachedFoodRepo,
  mealTemplateRepo,
  weightRepo,
  resetAllLocalData,
} = createRepositories(db);
