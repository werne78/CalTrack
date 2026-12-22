import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { db } from '../../db/db';
import { foodEntryRepo, mealTemplateRepo } from '../../db/repositories';
import {
  calculateDailyBudget,
  calculateDailyTotals,
  formatGermanDateLabel,
  getLocalDateString,
  shiftDateString,
} from '../../domain/calculations';
import {
  DEFAULT_PROFILE_SETTINGS,
  MEAL_LABELS,
  MEAL_ORDER,
  type FoodEntry,
  type MealType,
} from '../../domain/types';
import { MacroBar } from '../../components/MacroBar';

interface TodayViewProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  onOpenAddFood: (meal: MealType) => void;
}

export function TodayView({ selectedDate, onChangeDate, onOpenAddFood }: TodayViewProps) {
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FoodEntry | null>(null);
  const [editGrams, setEditGrams] = useState('');
  const [editKcal, setEditKcal] = useState('');
  const [editProtein, setEditProtein] = useState('');
  const [savingTemplateMeal, setSavingTemplateMeal] = useState<MealType | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const profile =
    useLiveQuery(() => db.profileSettings.get('default'), [], DEFAULT_PROFILE_SETTINGS) ??
    DEFAULT_PROFILE_SETTINGS;

  const entries = useLiveQuery(
    () => foodEntryRepo.listByDate(selectedDate),
    [selectedDate],
    [] as FoodEntry[],
  );

  const templates = useLiveQuery(() => mealTemplateRepo.listAll(), [], []);

  const totals = calculateDailyTotals(entries);
  const budget = calculateDailyBudget(totals, profile);
  const todayStr = getLocalDateString();

  function showToast(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2500);
  }

  function startEdit(entry: FoodEntry) {
    setEditingEntry(entry);
    setEditGrams(String(entry.grams));
    setEditKcal(String(entry.kcal));
    setEditProtein(String(entry.proteinG));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    const grams = Math.max(0, Number(editGrams) || 0);
    const kcal = Math.max(0, Math.round(Number(editKcal) || 0));
    const proteinG = Math.max(0, Math.round((Number(editProtein) || 0) * 10) / 10);
    await foodEntryRepo.update(editingEntry.id, { grams, kcal, proteinG });
    setEditingEntry(null);
    showToast('Eintrag aktualisiert.');
  }

  async function handleDeleteEntry(id: string) {
    await foodEntryRepo.remove(id);
    showToast('Eintrag gelöscht.');
  }

  async function handleApplyTemplate(templateId: string, name: string) {
    await mealTemplateRepo.applyToDate(templateId, selectedDate);
    setShowTemplatePicker(false);
    showToast(`Vorlage „${name}“ übernommen.`);
  }

  async function handleSaveMealAsTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!savingTemplateMeal) return;
    const trimmed = templateName.trim();
    if (!trimmed) return;
    const mealEntries = entries.filter((item) => item.meal === savingTemplateMeal);
    if (mealEntries.length === 0) return;

    await mealTemplateRepo.add({
      name: trimmed,
      meal: savingTemplateMeal,
      items: mealEntries.map((item) => ({
        name: item.name,
        grams: item.grams,
        kcal: item.kcal,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
      })),
    });
    setSavingTemplateMeal(null);
    setTemplateName('');
    showToast(`Vorlage „${trimmed}“ gespeichert.`);
  }

  return (
    <div className="space-y-4">
      {/* Date switcher */}
      <section className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          onClick={() => onChangeDate(shiftDateString(selectedDate, -1))}
          aria-label="Vorheriger Tag"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 active:bg-slate-200"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="text-center">
          <div className="text-sm font-semibold text-slate-900">
            {formatGermanDateLabel(selectedDate, todayStr)}
          </div>
          <div className="text-xs text-slate-500">{selectedDate}</div>
        </div>

        <div className="flex items-center gap-1">
          {selectedDate !== todayStr && (
            <button
              type="button"
              onClick={() => onChangeDate(todayStr)}
              className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              Heute
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateString(selectedDate, 1))}
            aria-label="Nächster Tag"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 active:bg-slate-200"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800"
        >
          {feedback}
        </div>
      )}

      {/* Summary card */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">Restbudget</p>
            <p
              className={`text-2xl font-bold ${
                budget.isOverKcal ? 'text-rose-600' : 'text-emerald-700'
              }`}
              data-testid="remaining-kcal"
            >
              {budget.isOverKcal
                ? `${Math.abs(budget.remainingKcal)} kcal über Ziel`
                : `${budget.remainingKcal} kcal`}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <div>{totals.entryCount} Einträge</div>
            <div>
              KH: <span className="font-medium text-slate-700">{totals.carbsG} g</span> · Fett:{' '}
              <span className="font-medium text-slate-700">{totals.fatG} g</span>
            </div>
          </div>
        </div>

        <MacroBar
          label="Kalorien"
          current={totals.kcal}
          target={profile.dailyKcalTarget}
          unit="kcal"
          accent="emerald"
        />

        <MacroBar
          label="Protein"
          current={totals.proteinG}
          target={profile.dailyProteinTargetG}
          unit="g"
          accent="blue"
        />

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenAddFood('breakfast')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            Lebensmittel
          </button>
          <button
            type="button"
            onClick={() => setShowTemplatePicker((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Layers className="h-4 w-4" />
            Vorlage übernehmen
          </button>
        </div>
      </section>

      {/* Template Picker */}
      {showTemplatePicker && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Vorlage für {selectedDate}</h2>
            <button
              type="button"
              onClick={() => setShowTemplatePicker(false)}
              aria-label="Vorlagen schließen"
              className="rounded p-1 text-slate-500 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {templates.length === 0 ? (
            <p className="text-xs text-slate-600">
              Noch keine Vorlagen gespeichert. Speichere eine Mahlzeit unten über „Als Vorlage“ oder
              lege eine unter „Mehr → Vorlagen“ an.
            </p>
          ) : (
            <div className="space-y-1.5">
              {templates.map((tpl) => {
                const tplKcal = tpl.items.reduce((acc, i) => acc + i.kcal, 0);
                const tplProt = Math.round(tpl.items.reduce((acc, i) => acc + i.proteinG, 0) * 10) / 10;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyTemplate(tpl.id, tpl.name)}
                    className="w-full flex items-center justify-between rounded-lg bg-white border border-slate-200 px-3 py-2 text-left hover:border-emerald-400"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">{tpl.name}</div>
                      <div className="text-xs text-slate-500">
                        {MEAL_LABELS[tpl.meal]} · {tpl.items.length} Positionen
                      </div>
                    </div>
                    <div className="text-right text-xs">
                      <div className="font-semibold text-slate-800">{Math.round(tplKcal)} kcal</div>
                      <div className="text-sky-700">{tplProt} g P</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Save meal as template inline form */}
      {savingTemplateMeal && (
        <form
          onSubmit={handleSaveMealAsTemplate}
          className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm space-y-2"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              {MEAL_LABELS[savingTemplateMeal]} als Vorlage speichern
            </h3>
            <button
              type="button"
              onClick={() => setSavingTemplateMeal(null)}
              aria-label="Abbrechen"
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="z. B. Büro-Frühstück"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Speichern
            </button>
          </div>
        </form>
      )}

      {/* Edit entry modal/card */}
      {editingEntry && (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-xl border border-emerald-300 bg-white p-4 shadow-md space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Bearbeiten: {editingEntry.name}
            </h3>
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              aria-label="Bearbeiten abbrechen"
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-xs text-slate-600">
              Gramm
              <input
                type="number"
                step="1"
                min="0"
                value={editGrams}
                onChange={(e) => setEditGrams(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs text-slate-600">
              Kalorien (kcal)
              <input
                type="number"
                step="1"
                min="0"
                value={editKcal}
                onChange={(e) => setEditKcal(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs text-slate-600">
              Protein (g)
              <input
                type="number"
                step="0.1"
                min="0"
                value={editProtein}
                onChange={(e) => setEditProtein(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
            >
              Änderungen speichern
            </button>
          </div>
        </form>
      )}

      {/* Grouped Meals */}
      <div className="space-y-3">
        {MEAL_ORDER.map((meal) => {
          const mealItems = entries.filter((e) => e.meal === meal);
          const mealTotals = calculateDailyTotals(mealItems);

          return (
            <section
              key={meal}
              className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 bg-slate-50/70">
                <div>
                  <h2 className="text-sm font-semibold text-slate-800">{MEAL_LABELS[meal]}</h2>
                  <p className="text-xs text-slate-500">
                    {mealTotals.kcal} kcal · {mealTotals.proteinG} g Protein
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  {mealItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSavingTemplateMeal(meal);
                        setTemplateName(`${MEAL_LABELS[meal]} Standard`);
                      }}
                      title="Mahlzeit als Vorlage speichern"
                      aria-label={`${MEAL_LABELS[meal]} als Vorlage speichern`}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Vorlage
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenAddFood(meal)}
                    aria-label={`Lebensmittel zu ${MEAL_LABELS[meal]} hinzufügen`}
                    className="inline-flex items-center justify-center rounded-md bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {mealItems.length === 0 ? (
                <div className="px-3.5 py-3 text-xs text-slate-400">
                  Noch keine Einträge für {MEAL_LABELS[meal]}.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {mealItems.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-900">
                          {entry.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {entry.grams} g · {entry.kcal} kcal ·{' '}
                          <span className="text-sky-700 font-medium">{entry.proteinG} g P</span>
                          {entry.carbsG !== undefined && ` · ${entry.carbsG} g KH`}
                          {entry.fatG !== undefined && ` · ${entry.fatG} g F`}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          aria-label={`${entry.name} bearbeiten`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry.id)}
                          aria-label={`${entry.name} löschen`}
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
          );
        })}
      </div>
    </div>
  );
}
