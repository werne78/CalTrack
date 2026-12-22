import Dexie, { type EntityTable } from 'dexie';
import type {
  CachedFood,
  FoodEntry,
  MealTemplate,
  ProfileSettings,
  WeightEntry,
} from '../domain/types';

export const CURRENT_SCHEMA_VERSION = 1;

export class CalTrackDatabase extends Dexie {
  profileSettings!: EntityTable<ProfileSettings, 'id'>;
  foodEntries!: EntityTable<FoodEntry, 'id'>;
  cachedFoods!: EntityTable<CachedFood, 'id'>;
  mealTemplates!: EntityTable<MealTemplate, 'id'>;
  weightEntries!: EntityTable<WeightEntry, 'id'>;

  constructor(name: string = 'CalTrackLocalDB') {
    super(name);

    this.version(CURRENT_SCHEMA_VERSION).stores({
      profileSettings: 'id',
      foodEntries: 'id, date, meal, [date+meal], createdAt',
      cachedFoods: 'id, name, isFavorite, lastUsedAt',
      mealTemplates: 'id, name, meal',
      weightEntries: 'id, &date',
    });
  }
}

export const db = new CalTrackDatabase();
