import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Play, Plus, Trash2 } from 'lucide-react';
import { mealTemplateRepo } from '../../db/repositories';
import { round1 } from '../../domain/calculations';
import { MEAL_LABELS, MEAL_ORDER, type MealType } from '../../domain/types';

interface TemplatesSectionProps {
  selectedDate: string;
  onApplied?: () => void;
}

export function TemplatesSection({ selectedDate, onApplied }: TemplatesSectionProps) {
  const templates = useLiveQuery(() => mealTemplateRepo.listAll(), [], []);
  const [name, setName] = useState('');
  const [meal, setMeal] = useState<MealType>('breakfast');
  const [itemName, setItemName] = useState('');
  const [itemGrams, setItemGrams] = useState('100');
  const [itemKcal, setItemKcal] = useState('');
  const [itemProtein, setItemProtein] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !itemName.trim()) return;

    await mealTemplateRepo.add({
      name: name.trim(),
      meal,
      items: [
        {
          name: itemName.trim(),
          grams: Math.max(1, Number(itemGrams) || 100),
          kcal: Math.max(0, Math.round(Number(itemKcal) || 0)),
          proteinG: Math.max(0, round1(Number(itemProtein) || 0)),
        },
      ],
    });

    setName('');
    setItemName('');
    setItemGrams('100');
    setItemKcal('');
    setItemProtein('');
    setStatus('Vorlage angelegt.');
    setTimeout(() => setStatus(null), 2500);
  }

  async function handleApply(id: string, tplName: string) {
    await mealTemplateRepo.applyToDate(id, selectedDate);
    setStatus(`Vorlage „${tplName}“ für ${selectedDate} übernommen.`);
    setTimeout(() => setStatus(null), 2500);
    onApplied?.();
  }

  return (
    <div className="space-y-4">
      {status && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          {status}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Neue 1-Tap-Vorlage anlegen
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="tpl-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Vorlagenname
            </label>
            <input
              id="tpl-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Büro-Frühstück"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="tpl-meal"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Mahlzeit
            </label>
            <select
              id="tpl-meal"
              value={meal}
              onChange={(e) => setMeal(e.target.value as MealType)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {MEAL_ORDER.map((m) => (
                <option key={m} value={m}>
                  {MEAL_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <label
              htmlFor="tpl-item-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Lebensmittel / Position
            </label>
            <input
              id="tpl-item-name"
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="z. B. Skyr + Haferflocken"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="tpl-item-grams"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Gramm
            </label>
            <input
              id="tpl-item-grams"
              type="number"
              min="1"
              required
              value={itemGrams}
              onChange={(e) => setItemGrams(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="tpl-item-kcal"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                kcal
              </label>
              <input
                id="tpl-item-kcal"
                type="number"
                min="0"
                required
                value={itemKcal}
                onChange={(e) => setItemKcal(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="tpl-item-prot"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Protein (g)
              </label>
              <input
                id="tpl-item-prot"
                type="number"
                min="0"
                step="0.1"
                required
                value={itemProtein}
                onChange={(e) => setItemProtein(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          Vorlage speichern
        </button>
      </form>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Gespeicherte Vorlagen ({templates.length})
        </h3>

        {templates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Noch keine Vorlagen vorhanden. Tipp: Du kannst auch jede Mahlzeit in „Heute“ direkt als
            Vorlage speichern.
          </div>
        ) : (
          templates.map((tpl) => {
            const totalKcal = Math.round(tpl.items.reduce((sum, i) => sum + i.kcal, 0));
            const totalProt = round1(tpl.items.reduce((sum, i) => sum + i.proteinG, 0));
            return (
              <div
                key={tpl.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {tpl.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {MEAL_LABELS[tpl.meal]} · {totalKcal} kcal · {totalProt} g Protein
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleApply(tpl.id, tpl.name)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                    >
                      <Play className="h-3 w-3" />
                      Anwenden
                    </button>
                    <button
                      type="button"
                      onClick={() => void mealTemplateRepo.remove(tpl.id)}
                      aria-label={`Vorlage ${tpl.name} löschen`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <ul className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                  {tpl.items.map((item, idx) => (
                    <li key={idx} className="flex justify-between">
                      <span>
                        {item.name} ({item.grams} g)
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {item.kcal} kcal · {item.proteinG} g P
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
