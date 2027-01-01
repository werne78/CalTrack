import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { cachedFoodRepo, foodEntryRepo } from '../../db/repositories';
import { round1 } from '../../domain/calculations';
import { MEAL_LABELS, type MealType } from '../../domain/types';
import {
  clearGeminiApiKey,
  estimateMealWithGemini,
  GEMINI_API_KEY_URL,
  GeminiNutritionError,
  getCachedGeminiModel,
  getGeminiApiKey,
  setCachedGeminiModel,
  setGeminiApiKey,
  testGeminiApiKey,
  type EstimatedFoodItem,
  type GeminiConfidence,
  type GeminiKeyCheckResult,
} from '../../services/geminiNutrition';

interface AiEstimatePanelProps {
  selectedDate: string;
  selectedMeal: MealType;
  isOnline: boolean;
  onItemsSaved: (message: string) => void;
}

const EXAMPLE_PROMPTS = [
  '2 Scheiben Vollkornbrot mit Frischkäse und 2 gekochte Eier',
  '1 mittelgroßer Teller Spaghetti Bolognese mit Parmesan',
  '250 g Magerquark mit 1 Banane und 30 g Haferflocken',
];

const CONFIDENCE_STYLES: Record<GeminiConfidence, { label: string; className: string }> = {
  high: {
    label: 'genau',
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  medium: {
    label: 'geschätzt',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  },
  low: {
    label: 'grob',
    className: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  },
};

export function AiEstimatePanel({
  selectedDate,
  selectedMeal,
  isOnline,
  onItemsSaved,
}: AiEstimatePanelProps) {
  const [apiKey, setApiKey] = useState<string>(() => getGeminiApiKey());
  const [activeModel, setActiveModel] = useState<string>(() => getCachedGeminiModel());
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [keyInput, setKeyInput] = useState('');
  const [showKeyConfig, setShowKeyConfig] = useState<boolean>(() => !getGeminiApiKey());
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [keyCheckResult, setKeyCheckResult] = useState<GeminiKeyCheckResult | null>(null);

  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftItems, setDraftItems] = useState<EstimatedFoodItem[]>([]);
  const [estimateNote, setEstimateNote] = useState<string | undefined>(undefined);
  const [saveToCache, setSaveToCache] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  function handleSaveKey(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) return;
    setGeminiApiKey(trimmed);
    setApiKey(trimmed);
    setKeyInput('');
    setShowKeyConfig(false);
    setKeyCheckResult(null);
    setError(null);
  }

  async function handleTestKey() {
    const candidateKey = keyInput.trim() || apiKey;
    if (!candidateKey) {
      setKeyCheckResult({
        ok: false,
        message: 'Bitte zuerst einen API-Key eingeben.',
        latencyMs: 0,
      });
      return;
    }
    setIsTestingKey(true);
    setKeyCheckResult(null);
    try {
      const result = await testGeminiApiKey(candidateKey);
      setKeyCheckResult(result);
      if (result.model) setActiveModel(result.model);
      if (result.availableModels) setAvailableModels(result.availableModels);
    } finally {
      setIsTestingKey(false);
    }
  }

  function handleRemoveKey() {
    clearGeminiApiKey();
    setApiKey('');
    setKeyInput('');
    setShowKeyConfig(true);
    setKeyCheckResult(null);
    setDraftItems([]);
    setEstimateNote(undefined);
  }

  async function handleEstimate(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || !apiKey) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);

    try {
      const result = await estimateMealWithGemini(prompt, {
        apiKey,
        signal: controller.signal,
      });
      setDraftItems(result.items);
      setEstimateNote(result.note);
      if (result.usedModel) setActiveModel(result.usedModel);
    } catch (err) {
      if (err instanceof GeminiNutritionError && err.code === 'aborted') return;
      setError(
        err instanceof Error ? err.message : 'Fehler bei der KI-Schätzung mit Gemini.',
      );
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }

  function updateDraftItem(
    index: number,
    field: keyof Omit<EstimatedFoodItem, 'confidence'>,
    value: string,
  ) {
    setDraftItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'name') return { ...item, name: value };
        const parsed = Math.max(0, Number(value) || 0);
        return {
          ...item,
          [field]: field === 'grams' || field === 'kcal' ? Math.round(parsed) : round1(parsed),
        };
      }),
    );
  }

  function removeDraftItem(index: number) {
    setDraftItems((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleConfirmAll() {
    if (draftItems.length === 0) return;

    for (const item of draftItems) {
      const name = item.name.trim();
      if (!name) continue;
      const grams = Math.max(1, item.grams);
      await foodEntryRepo.add({
        date: selectedDate,
        meal: selectedMeal,
        name,
        grams,
        kcal: item.kcal,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
        source: 'ai',
      });

      if (saveToCache && grams > 0) {
        const factor = 100 / grams;
        await cachedFoodRepo.upsert({
          id: `local:${name.toLowerCase().replace(/\s+/g, '-')}`,
          name,
          kcalPer100g: Math.round(item.kcal * factor),
          proteinPer100g: round1(item.proteinG * factor),
          carbsPer100g: round1(item.carbsG * factor),
          fatPer100g: round1(item.fatG * factor),
          isFavorite: false,
        });
      }
    }

    const count = draftItems.length;
    setDraftItems([]);
    setEstimateNote(undefined);
    setPrompt('');
    onItemsSaved(
      count === 1
        ? '1 KI-Position gespeichert.'
        : `${count} KI-Positionen gespeichert.`,
    );
  }

  const totalKcal = draftItems.reduce((sum, i) => sum + i.kcal, 0);
  const totalProtein = round1(draftItems.reduce((sum, i) => sum + i.proteinG, 0));

  if (showKeyConfig || !apiKey) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Gemini KI-Schätzung (eigener API-Key)
            </h2>
          </div>
          {apiKey && (
            <button
              type="button"
              onClick={() => setShowKeyConfig(false)}
              aria-label="Key-Einstellung schließen"
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Beschreibe ganze Mahlzeiten in Alltagssprache (z. B. Restaurant oder selbst gekocht) und
          lasse Nährwerte automatisch schätzen. Dafür hinterlegst du einmalig deinen eigenen{' '}
          <a
            href={GEMINI_API_KEY_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-emerald-700 dark:text-emerald-400 underline"
          >
            kostenlosen Gemini-API-Key (Google AI Studio)
            <ExternalLink className="h-3 w-3" />
          </a>
          .
        </p>

        <form onSubmit={handleSaveKey} className="space-y-2">
          <label
            htmlFor="gemini-api-key-input"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Gemini API-Key
          </label>
          <input
            id="gemini-api-key-input"
            type="password"
            autoComplete="off"
            required
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="AIza..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isTestingKey || !isOnline || (!keyInput.trim() && !apiKey)}
              onClick={() => void handleTestKey()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              {isTestingKey ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Prüfe…
                </>
              ) : (
                'Key testen'
              )}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Key lokal speichern
            </button>
          </div>
        </form>

        {keyCheckResult && (
          <div
            role={keyCheckResult.ok ? 'status' : 'alert'}
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              keyCheckResult.ok
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
            }`}
          >
            {keyCheckResult.message}
          </div>
        )}

        {availableModels.length > 0 && (
          <div>
            <label
              htmlFor="gemini-model-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Bevorzugtes Gemini-Modell
            </label>
            <select
              id="gemini-model-select"
              value={activeModel}
              onChange={(e) => {
                setActiveModel(e.target.value);
                setCachedGeminiModel(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              {availableModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        )}

        {apiKey && (
          <button
            type="button"
            onClick={handleRemoveKey}
            className="w-full rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70"
          >
            Gespeicherten Key entfernen
          </button>
        )}

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Datenschutz: Dein Key wird ausschließlich lokal in diesem Browser gespeichert und{' '}
          <strong>nicht</strong> in JSON-Backups exportiert. Nur deine Mahlzeiten-Beschreibung wird
          bei Klick an die Gemini API gesendet.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <form
        onSubmit={handleEstimate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3"
      >
        <div className="flex items-center justify-between">
          <label
            htmlFor="ai-meal-prompt"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Mahlzeit beschreiben
          </label>
          <button
            type="button"
            onClick={() => setShowKeyConfig(true)}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 underline hover:text-emerald-700 dark:hover:text-emerald-400"
          >
            API-Key verwalten
          </button>
        </div>

        <textarea
          id="ai-meal-prompt"
          rows={3}
          required
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="z. B. 2 Scheiben Vollkornbrot mit Frischkäse, 2 gekochte Eier und 1 Apfel"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
        />

        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_PROMPTS.map((ex, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setPrompt(ex)}
              className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-left"
            >
              {ex.length > 36 ? `${ex.slice(0, 36)}…` : ex}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={isLoading || !isOnline || prompt.trim().length < 2}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Gemini schätzt Nährwerte…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Mit Gemini schätzen
              </>
            )}
          </button>
          {isLoading && (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setIsLoading(false);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Abbrechen
            </button>
          )}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {draftItems.length > 0 && (
        <div
          className="rounded-xl border-2 border-emerald-500 bg-white dark:bg-slate-900 p-4 shadow-md space-y-3"
          data-testid="ai-estimate-review"
        >
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Vorschlag prüfen ({draftItems.length})
            </h3>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Gesamt: {totalKcal} kcal · {totalProtein} g P
            </span>
          </div>

          {estimateNote && (
            <p className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300">
              Hinweis: {estimateNote}
            </p>
          )}

          <div className="space-y-3">
            {draftItems.map((item, idx) => {
              const badge = CONFIDENCE_STYLES[item.confidence];
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Position ${idx + 1} Name`}
                      value={item.name}
                      onChange={(e) => updateDraftItem(idx, 'name', e.target.value)}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-sm font-medium text-slate-900 dark:text-slate-100"
                    />
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}>
                      {badge.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeDraftItem(idx)}
                      aria-label={`${item.name} entfernen`}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <label className="text-slate-600 dark:text-slate-400">
                      g
                      <input
                        type="number"
                        min="1"
                        value={item.grams}
                        onChange={(e) => updateDraftItem(idx, 'grams', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-slate-600 dark:text-slate-400">
                      kcal
                      <input
                        type="number"
                        min="0"
                        value={item.kcal}
                        onChange={(e) => updateDraftItem(idx, 'kcal', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-slate-600 dark:text-slate-400">
                      Prot (g)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={item.proteinG}
                        onChange={(e) => updateDraftItem(idx, 'proteinG', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-slate-600 dark:text-slate-400">
                      KH (g)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={item.carbsG}
                        onChange={(e) => updateDraftItem(idx, 'carbsG', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-slate-600 dark:text-slate-400">
                      Fett (g)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={item.fatG}
                        onChange={(e) => updateDraftItem(idx, 'fatG', e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={saveToCache}
              onChange={(e) => setSaveToCache(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500"
            />
            Positionen auch im lokalen Verlauf/Cache speichern
          </label>

          <button
            type="button"
            onClick={() => void handleConfirmAll()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Check className="h-4 w-4" />
            Zu {MEAL_LABELS[selectedMeal]} hinzufügen
          </button>
        </div>
      )}
    </section>
  );
}
