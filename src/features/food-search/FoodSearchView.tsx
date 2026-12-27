import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  Star,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { cachedFoodRepo, foodEntryRepo } from '../../db/repositories';
import { round1, scaleNutrientsByGrams } from '../../domain/calculations';
import {
  MEAL_LABELS,
  MEAL_ORDER,
  type CachedFood,
  type MealType,
} from '../../domain/types';
import {
  OFF_ATTRIBUTION_URL,
  OFF_LICENSE_URL,
  OffSearchError,
  offItemToCachedFood,
  searchOpenFoodFacts,
  type OffSearchItem,
} from '../../services/openFoodFacts';
import { AiEstimatePanel } from './AiEstimatePanel';

type SearchTab = 'off' | 'ai' | 'cache' | 'manual';

interface FoodSearchViewProps {
  selectedDate: string;
  selectedMeal: MealType;
  onChangeMeal: (meal: MealType) => void;
  isOnline: boolean;
  onFoodAdded?: () => void;
}

interface PortionDraft {
  source: 'off' | 'cache';
  id: string;
  offCode?: string;
  name: string;
  brand?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  isFavorite: boolean;
}

const QUICK_GRAMS = [50, 100, 150, 200, 250];

export function FoodSearchView({
  selectedDate,
  selectedMeal,
  onChangeMeal,
  isOnline,
  onFoodAdded,
}: FoodSearchViewProps) {
  const [activeTab, setActiveTab] = useState<SearchTab>(isOnline ? 'off' : 'cache');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<OffSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const [cacheFilter, setCacheFilter] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [portionDraft, setPortionDraft] = useState<PortionDraft | null>(null);
  const [portionGrams, setPortionGrams] = useState('100');

  // Manual form state
  const [manualName, setManualName] = useState('');
  const [manualGrams, setManualGrams] = useState('100');
  const [manualKcal, setManualKcal] = useState('');
  const [manualProtein, setManualProtein] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [manualFat, setManualFat] = useState('');
  const [saveManualToCache, setSaveManualToCache] = useState(true);

  const [toast, setToast] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cachedFoods = useLiveQuery(() => cachedFoodRepo.listRecent(100), [], [] as CachedFood[]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  async function runOffSearch(term: string) {
    const trimmed = term.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      setHasSearched(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsSearching(true);
    setSearchError(null);
    setHasSearched(true);

    try {
      const items = await searchOpenFoodFacts(trimmed, {
        signal: controller.signal,
        timeoutMs: 8000,
      });
      setResults(items);
    } catch (err) {
      if (err instanceof OffSearchError && err.code === 'aborted') {
        return;
      }
      setResults([]);
      setSearchError(
        err instanceof Error
          ? err.message
          : 'Fehler bei der Suche in Open Food Facts.',
      );
    } finally {
      if (abortRef.current === controller) {
        setIsSearching(false);
      }
    }
  }

  // Debounced OFF search
  useEffect(() => {
    if (activeTab !== 'off') return;
    if (query.trim().length < 2) {
      setResults([]);
      setSearchError(null);
      setHasSearched(false);
      return;
    }
    const timer = setTimeout(() => {
      void runOffSearch(query);
    }, 350);
    return () => clearTimeout(timer);
  }, [query, activeTab]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  function openPortionForOff(item: OffSearchItem) {
    setPortionDraft({
      source: 'off',
      id: item.id,
      offCode: item.offCode,
      name: item.name,
      brand: item.brand,
      kcalPer100g: item.kcalPer100g,
      proteinPer100g: item.proteinPer100g,
      carbsPer100g: item.carbsPer100g,
      fatPer100g: item.fatPer100g,
      isFavorite: false,
    });
    setPortionGrams('100');
  }

  function openPortionForCache(food: CachedFood) {
    setPortionDraft({
      source: 'cache',
      id: food.id,
      offCode: food.id.startsWith('off:') ? food.id.slice(4) : undefined,
      name: food.name,
      brand: food.brand,
      kcalPer100g: food.kcalPer100g,
      proteinPer100g: food.proteinPer100g,
      carbsPer100g: food.carbsPer100g,
      fatPer100g: food.fatPer100g,
      isFavorite: food.isFavorite,
    });
    setPortionGrams('100');
  }

  async function handleConfirmPortion(e: React.FormEvent) {
    e.preventDefault();
    if (!portionDraft) return;
    const grams = Math.max(1, Number(portionGrams) || 0);
    const scaled = scaleNutrientsByGrams(portionDraft, grams);

    await foodEntryRepo.add({
      date: selectedDate,
      meal: selectedMeal,
      name: portionDraft.brand ? `${portionDraft.name} (${portionDraft.brand})` : portionDraft.name,
      grams,
      kcal: scaled.kcal,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
      source: portionDraft.source,
      offCode: portionDraft.offCode,
    });

    await cachedFoodRepo.upsert(
      portionDraft.source === 'off'
        ? offItemToCachedFood(
            {
              id: portionDraft.id,
              offCode: portionDraft.offCode ?? portionDraft.id,
              name: portionDraft.name,
              brand: portionDraft.brand,
              kcalPer100g: portionDraft.kcalPer100g,
              proteinPer100g: portionDraft.proteinPer100g,
              carbsPer100g: portionDraft.carbsPer100g,
              fatPer100g: portionDraft.fatPer100g,
              isImplausible: false,
            },
            portionDraft.isFavorite,
          )
        : {
            id: portionDraft.id,
            name: portionDraft.name,
            brand: portionDraft.brand,
            kcalPer100g: portionDraft.kcalPer100g,
            proteinPer100g: portionDraft.proteinPer100g,
            carbsPer100g: portionDraft.carbsPer100g,
            fatPer100g: portionDraft.fatPer100g,
            isFavorite: portionDraft.isFavorite,
          },
    );

    const addedName = portionDraft.name;
    setPortionDraft(null);
    showToast(`„${addedName}“ (${grams} g) eingetragen.`);
    onFoodAdded?.();
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = manualName.trim();
    const grams = Math.max(1, Number(manualGrams) || 100);
    const kcal = Math.max(0, Math.round(Number(manualKcal) || 0));
    const proteinG = Math.max(0, round1(Number(manualProtein) || 0));
    const carbsG = manualCarbs.trim() !== '' ? Math.max(0, round1(Number(manualCarbs) || 0)) : undefined;
    const fatG = manualFat.trim() !== '' ? Math.max(0, round1(Number(manualFat) || 0)) : undefined;

    if (!name) return;

    await foodEntryRepo.add({
      date: selectedDate,
      meal: selectedMeal,
      name,
      grams,
      kcal,
      proteinG,
      carbsG,
      fatG,
      source: 'manual',
    });

    if (saveManualToCache && grams > 0) {
      const factor = 100 / grams;
      await cachedFoodRepo.upsert({
        id: `local:${name.toLowerCase().replace(/\s+/g, '-')}`,
        name,
        kcalPer100g: Math.round(kcal * factor),
        proteinPer100g: round1(proteinG * factor),
        carbsPer100g: carbsG !== undefined ? round1(carbsG * factor) : undefined,
        fatPer100g: fatG !== undefined ? round1(fatG * factor) : undefined,
        isFavorite: false,
      });
    }

    setManualName('');
    setManualGrams('100');
    setManualKcal('');
    setManualProtein('');
    setManualCarbs('');
    setManualFat('');
    showToast(`„${name}“ manuell eingetragen.`);
    onFoodAdded?.();
  }

  const filteredCache = cachedFoods.filter((item) => {
    if (favoritesOnly && !item.isFavorite) return false;
    const term = cacheFilter.trim().toLowerCase();
    if (!term) return true;
    return (
      item.name.toLowerCase().includes(term) ||
      (item.brand?.toLowerCase().includes(term) ?? false)
    );
  });

  const scaledPreview = portionDraft
    ? scaleNutrientsByGrams(portionDraft, Math.max(0, Number(portionGrams) || 0))
    : null;

  return (
    <div className="space-y-4">
      {/* Meal & Date selector */}
      <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Eintragen für Datum:</span>
          <span className="font-semibold text-slate-800">{selectedDate}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Mahlzeit auswählen">
          {MEAL_ORDER.map((meal) => (
            <button
              key={meal}
              type="button"
              onClick={() => onChangeMeal(meal)}
              className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                selectedMeal === meal
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {MEAL_LABELS[meal]}
            </button>
          ))}
        </div>
      </section>

      {/* Offline Banner */}
      {!isOnline && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <WifiOff className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <p className="font-semibold">Offline-Modus aktiv</p>
            <p>Nur lokaler Cache, Favoriten, Vorlagen &amp; manuelle Eingabe verfügbar.</p>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
        >
          {toast}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="grid grid-cols-4 rounded-xl bg-slate-200/70 p-1 text-xs font-medium" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'off'}
          onClick={() => setActiveTab('off')}
          className={`rounded-lg py-2 transition-colors ${
            activeTab === 'off' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Suche
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ai'}
          onClick={() => setActiveTab('ai')}
          className={`rounded-lg py-2 transition-colors ${
            activeTab === 'ai' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          KI (Gemini)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cache'}
          onClick={() => setActiveTab('cache')}
          className={`rounded-lg py-2 transition-colors ${
            activeTab === 'cache' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Verlauf
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'manual'}
          onClick={() => setActiveTab('manual')}
          className={`rounded-lg py-2 transition-colors ${
            activeTab === 'manual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Manuell
        </button>
      </div>

      {/* Portion Scaling Drawer/Card */}
      {portionDraft && scaledPreview && (
        <form
          onSubmit={handleConfirmPortion}
          className="rounded-xl border-2 border-emerald-500 bg-white p-4 shadow-md space-y-3"
          data-testid="portion-modal"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{portionDraft.name}</h3>
              {portionDraft.brand && (
                <p className="text-xs text-slate-500">{portionDraft.brand}</p>
              )}
              <p className="text-xs text-slate-500 mt-0.5">
                Pro 100 g: {portionDraft.kcalPer100g} kcal · {portionDraft.proteinPer100g} g Protein
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPortionDraft(null)}
              aria-label="Portionsauswahl schließen"
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2">
            <label htmlFor="portion-grams-input" className="block text-xs font-medium text-slate-700">
              Menge in Gramm
            </label>
            <input
              id="portion-grams-input"
              type="number"
              min="1"
              step="1"
              required
              value={portionGrams}
              onChange={(e) => setPortionGrams(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-semibold focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_GRAMS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setPortionGrams(String(g))}
                  className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                >
                  {g} g
                </button>
              ))}
            </div>
          </div>

          <div
            className="grid grid-cols-4 gap-2 rounded-lg bg-slate-50 p-2.5 text-center"
            data-testid="scaled-preview"
          >
            <div>
              <div className="text-xs text-slate-500">Kalorien</div>
              <div className="text-sm font-bold text-emerald-700">{scaledPreview.kcal} kcal</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Protein</div>
              <div className="text-sm font-bold text-sky-700">{scaledPreview.proteinG} g</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">KH</div>
              <div className="text-sm font-semibold text-slate-700">
                {scaledPreview.carbsG ?? '–'} g
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Fett</div>
              <div className="text-sm font-semibold text-slate-700">
                {scaledPreview.fatG ?? '–'} g
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={portionDraft.isFavorite}
              onChange={(e) =>
                setPortionDraft((prev) => (prev ? { ...prev, isFavorite: e.target.checked } : prev))
              }
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Als Favorit im lokalen Cache merken
          </label>

          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Zu {MEAL_LABELS[selectedMeal]} hinzufügen
          </button>
        </form>
      )}

      {/* TAB 1: Open Food Facts Search */}
      {activeTab === 'off' && (
        <section className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runOffSearch(query);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Lebensmittel bei Open Food Facts suchen"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="z. B. Magerquark, Haferflocken, Skyr…"
                className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching || query.trim().length < 2}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Suchen
            </button>
          </form>

          {isSearching && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Suche in Open Food Facts…
            </div>
          )}

          {searchError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-2"
            >
              <p>{searchError}</p>
              <button
                type="button"
                onClick={() => void runOffSearch(query)}
                className="rounded-md bg-white px-2.5 py-1 font-medium text-rose-700 border border-rose-200 hover:bg-rose-100"
              >
                Erneut versuchen
              </button>
            </div>
          )}

          {!isSearching && !searchError && hasSearched && results.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
              Keine Treffer für „{query}“. Versuche einen anderen Begriff oder trage das Lebensmittel
              manuell ein.
            </div>
          )}

          {results.length > 0 && (
            <ul className="space-y-2" data-testid="off-results-list">
              {results.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                      {item.brand && <div className="text-xs text-slate-500">{item.brand}</div>}
                      <div className="mt-1 text-xs text-slate-600">
                        {item.kcalPer100g} kcal ·{' '}
                        <span className="font-medium text-sky-700">
                          {item.proteinPer100g} g Protein
                        </span>{' '}
                        <span className="text-slate-400">/ 100 g</span>
                      </div>
                      {item.isImplausible && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          {item.plausibilityWarning}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openPortionForOff(item)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Wählen
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* ODbL Attribution Footer */}
          <footer className="rounded-xl border border-slate-200 bg-slate-100/70 p-3 text-[11px] text-slate-600 space-y-1">
            <p className="font-medium text-slate-700">Quelle: Open Food Facts (ODbL)</p>
            <p>
              Nährwertdaten stammen aus der freien Datenbank{' '}
              <a
                href={OFF_ATTRIBUTION_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 underline hover:text-emerald-700"
              >
                Open Food Facts
                <ExternalLink className="h-2.5 w-2.5" />
              </a>{' '}
              unter der{' '}
              <a
                href={OFF_LICENSE_URL}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-emerald-700"
              >
                Open Database License (ODbL)
              </a>
              . Ausgewählte Produkte werden für die Offline-Nutzung lokal in deinem Browser
              zwischengespeichert.
            </p>
          </footer>
        </section>
      )}

      {/* TAB 1b: KI (Gemini BYOK) */}
      {activeTab === 'ai' && (
        <AiEstimatePanel
          selectedDate={selectedDate}
          selectedMeal={selectedMeal}
          isOnline={isOnline}
          onItemsSaved={(msg) => {
            showToast(msg);
            onFoodAdded?.();
          }}
        />
      )}

      {/* TAB 2: Local Cache & Favorites */}
      {activeTab === 'cache' && (
        <section className="space-y-3">
          <div className="flex gap-2">
            <input
              type="search"
              aria-label="Lokalen Cache durchsuchen"
              value={cacheFilter}
              onChange={(e) => setCacheFilter(e.target.value)}
              placeholder="Im lokalen Cache filtern…"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              aria-pressed={favoritesOnly}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium ${
                favoritesOnly
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-amber-400 text-amber-500' : ''}`} />
              Favoriten
            </button>
          </div>

          {filteredCache.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
              {favoritesOnly
                ? 'Noch keine Favoriten markiert.'
                : 'Noch keine Lebensmittel im lokalen Cache. Suche ein Produkt oder trage eines manuell ein.'}
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredCache.map((food) => (
                <li
                  key={food.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => openPortionForCache(food)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-sm font-medium text-slate-900">{food.name}</div>
                    {food.brand && <div className="text-xs text-slate-500">{food.brand}</div>}
                    <div className="text-xs text-slate-500 mt-0.5">
                      {food.kcalPer100g} kcal · {food.proteinPer100g} g P / 100 g
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void cachedFoodRepo.toggleFavorite(food.id)}
                      aria-label={
                        food.isFavorite
                          ? `${food.name} aus Favoriten entfernen`
                          : `${food.name} als Favorit markieren`
                      }
                      className="rounded-md p-1.5 text-slate-400 hover:bg-amber-50"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          food.isFavorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => void cachedFoodRepo.remove(food.id)}
                      aria-label={`${food.name} aus Cache entfernen`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* TAB 3: Manual Entry */}
      {activeTab === 'manual' && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">Manuell erfassen</h2>

          <div>
            <label htmlFor="manual-name" className="block text-xs font-medium text-slate-700">
              Bezeichnung *
            </label>
            <input
              id="manual-name"
              type="text"
              required
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="z. B. Magerquark mit Beeren"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="manual-grams" className="block text-xs font-medium text-slate-700">
                Gramm *
              </label>
              <input
                id="manual-grams"
                type="number"
                min="1"
                step="1"
                required
                value={manualGrams}
                onChange={(e) => setManualGrams(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="manual-kcal" className="block text-xs font-medium text-slate-700">
                Kalorien (kcal) *
              </label>
              <input
                id="manual-kcal"
                type="number"
                min="0"
                step="1"
                required
                value={manualKcal}
                onChange={(e) => setManualKcal(e.target.value)}
                placeholder="320"
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="manual-protein" className="block text-xs font-medium text-slate-700">
                Protein (g) *
              </label>
              <input
                id="manual-protein"
                type="number"
                min="0"
                step="0.1"
                required
                value={manualProtein}
                onChange={(e) => setManualProtein(e.target.value)}
                placeholder="35"
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="manual-carbs" className="block text-xs font-medium text-slate-700">
                Kohlenhydrate (g, optional)
              </label>
              <input
                id="manual-carbs"
                type="number"
                min="0"
                step="0.1"
                value={manualCarbs}
                onChange={(e) => setManualCarbs(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="manual-fat" className="block text-xs font-medium text-slate-700">
                Fett (g, optional)
              </label>
              <input
                id="manual-fat"
                type="number"
                min="0"
                step="0.1"
                value={manualFat}
                onChange={(e) => setManualFat(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={saveManualToCache}
              onChange={(e) => setSaveManualToCache(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Auch im lokalen Verlauf/Cache speichern (auf 100 g umgerechnet)
          </label>

          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Eintrag speichern
          </button>
        </form>
      )}
    </div>
  );
}
