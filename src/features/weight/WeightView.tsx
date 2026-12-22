import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { db } from '../../db/db';
import { weightRepo } from '../../db/repositories';
import { calculateWeightTrend, getLocalDateString, round1 } from '../../domain/calculations';
import { DEFAULT_PROFILE_SETTINGS, type WeightEntry } from '../../domain/types';
import { WeightChart } from '../../components/WeightChart';

export function WeightView() {
  const [date, setDate] = useState(getLocalDateString());
  const [weightInput, setWeightInput] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const profile =
    useLiveQuery(() => db.profileSettings.get('default'), [], DEFAULT_PROFILE_SETTINGS) ??
    DEFAULT_PROFILE_SETTINGS;

  const entries = useLiveQuery(() => weightRepo.listAll(), [], [] as WeightEntry[]);
  const trendPoints = calculateWeightTrend(entries, 7);
  const latest = trendPoints.length > 0 ? trendPoints[trendPoints.length - 1]! : null;
  const baselineKg = profile.startWeightKg ?? trendPoints[0]?.weightKg;
  const deltaKg =
    latest && baselineKg !== undefined ? round1(latest.weightKg - baselineKg) : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(weightInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500) return;

    await weightRepo.upsertByDate({
      date,
      weightKg: round1(parsed),
      note,
    });
    setWeightInput('');
    setNote('');
    setStatus(`Gewicht (${round1(parsed)} kg) für ${date} gespeichert.`);
    setTimeout(() => setStatus(null), 2500);
  }

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-[11px] text-slate-500">Aktuell</div>
          <div className="text-lg font-bold text-slate-900" data-testid="latest-weight">
            {latest ? `${latest.weightKg.toFixed(1)} kg` : '–'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-[11px] text-slate-500">7-Tage-Trend</div>
          <div className="text-lg font-bold text-emerald-700" data-testid="trend-7d-weight">
            {latest ? `${latest.rollingAvg7d.toFixed(2)} kg` : '–'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-[11px] text-slate-500">Differenz</div>
          <div className="text-lg font-bold text-slate-900">
            {deltaKg !== null ? `${deltaKg > 0 ? '+' : ''}${deltaKg.toFixed(1)} kg` : '–'}
          </div>
        </div>
      </section>

      {status && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
        >
          {status}
        </div>
      )}

      {/* Quick Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <h2 className="text-sm font-semibold text-slate-900">Gewicht eintragen</h2>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="weight-date" className="block text-xs font-medium text-slate-700">
              Datum
            </label>
            <input
              id="weight-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="weight-kg" className="block text-xs font-medium text-slate-700">
              Gewicht (kg) *
            </label>
            <input
              id="weight-kg"
              type="number"
              step="0.1"
              min="20"
              max="400"
              required
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="z. B. 82.4"
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="weight-note" className="block text-xs font-medium text-slate-700">
            Notiz (optional)
          </label>
          <input
            id="weight-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="z. B. morgens nüchtern"
            className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          Gewicht speichern
        </button>
      </form>

      {/* SVG Trend Chart */}
      <WeightChart points={trendPoints} />

      {/* History Table */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
          <h3 className="text-sm font-semibold text-slate-800">
            Letzte Einträge ({trendPoints.length})
          </h3>
        </div>

        {trendPoints.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500">Noch keine Einträge.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-slate-500">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Datum</th>
                  <th className="px-2 py-2 font-medium">Gewicht</th>
                  <th className="px-2 py-2 font-medium">7T-Trend</th>
                  <th className="px-2 py-2 font-medium">Notiz</th>
                  <th className="px-2 py-2 text-right font-medium">Aktion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...trendPoints].reverse().map((p) => (
                  <tr key={p.id}>
                    <td className="px-3.5 py-2.5 font-medium text-slate-800">{p.date}</td>
                    <td className="px-2 py-2.5 text-slate-900">{p.weightKg.toFixed(1)} kg</td>
                    <td className="px-2 py-2.5 font-medium text-emerald-700">
                      {p.rollingAvg7d.toFixed(2)} kg
                    </td>
                    <td className="px-2 py-2.5 text-slate-500 max-w-[110px] truncate">
                      {p.note ?? '–'}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void weightRepo.remove(p.id)}
                        aria-label={`Gewicht vom ${p.date} löschen`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
