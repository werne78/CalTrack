import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Calculator,
  Download,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '../../db/db';
import {
  exportBackupJson,
  exportFoodEntriesCsv,
  exportWeightEntriesCsv,
  importBackupJson,
} from '../../db/backup';
import {
  foodEntryRepo,
  profileRepo,
  resetAllLocalData,
  weightRepo,
} from '../../db/repositories';
import { estimateDailyKcalSuggestion, getLocalDateString } from '../../domain/calculations';
import {
  DEFAULT_PROFILE_SETTINGS,
  type ActivityLevel,
  type BiologicalSex,
} from '../../domain/types';
import { OFF_ATTRIBUTION_URL, OFF_LICENSE_URL } from '../../services/openFoodFacts';
import { clearGeminiApiKey } from '../../services/geminiNutrition';
import { TemplatesSection } from '../templates/TemplatesSection';

type MoreTab = 'targets' | 'templates' | 'data' | 'privacy';

interface SettingsViewProps {
  selectedDate: string;
  onTemplateApplied?: () => void;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SettingsView({ selectedDate, onTemplateApplied }: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<MoreTab>('targets');
  const profile =
    useLiveQuery(() => db.profileSettings.get('default'), [], DEFAULT_PROFILE_SETTINGS) ??
    DEFAULT_PROFILE_SETTINGS;

  // Target form state
  const [kcalTarget, setKcalTarget] = useState(String(profile.dailyKcalTarget));
  const [proteinTarget, setProteinTarget] = useState(String(profile.dailyProteinTargetG));
  const [startWeight, setStartWeight] = useState(
    profile.startWeightKg ? String(profile.startWeightKg) : '',
  );

  // Local TDEE helper state
  const [showHelper, setShowHelper] = useState(false);
  const [sex, setSex] = useState<BiologicalSex>(profile.sex ?? 'male');
  const [heightCm, setHeightCm] = useState(profile.heightCm ? String(profile.heightCm) : '178');
  const [ageYears, setAgeYears] = useState(profile.ageYears ? String(profile.ageYears) : '32');
  const [activity, setActivity] = useState<ActivityLevel>(profile.activityLevel ?? 'light');

  // Import/Export & Reset state
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [resetStep, setResetStep] = useState<0 | 1>(0);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setKcalTarget(String(profile.dailyKcalTarget));
    setProteinTarget(String(profile.dailyProteinTargetG));
    setStartWeight(profile.startWeightKg ? String(profile.startWeightKg) : '');
    if (profile.sex) setSex(profile.sex);
    if (profile.heightCm) setHeightCm(String(profile.heightCm));
    if (profile.ageYears) setAgeYears(String(profile.ageYears));
    if (profile.activityLevel) setActivity(profile.activityLevel);
  }, [profile]);

  function notify(type: 'success' | 'error', text: string) {
    setStatusMessage({ type, text });
  }

  async function handleSaveTargets(e: React.FormEvent) {
    e.preventDefault();
    const dailyKcalTarget = Math.max(800, Math.round(Number(kcalTarget) || 2250));
    const dailyProteinTargetG = Math.max(30, Math.round(Number(proteinTarget) || 165));
    const parsedStartWeight = startWeight.trim() ? Number(startWeight.replace(',', '.')) : undefined;

    await profileRepo.save({
      dailyKcalTarget,
      dailyProteinTargetG,
      startWeightKg:
        parsedStartWeight && Number.isFinite(parsedStartWeight) ? parsedStartWeight : undefined,
      sex,
      heightCm: Number(heightCm) || undefined,
      ageYears: Number(ageYears) || undefined,
      activityLevel: activity,
    });
    notify('success', 'Ziele lokal gespeichert.');
  }

  function handleApplyHelper(useDeficit: boolean) {
    const w = Number(startWeight.replace(',', '.')) || 80;
    const h = Number(heightCm) || 175;
    const a = Number(ageYears) || 30;
    const suggestion = estimateDailyKcalSuggestion({
      sex,
      weightKg: w,
      heightCm: h,
      ageYears: a,
      activityLevel: activity,
    });
    setKcalTarget(String(useDeficit ? suggestion.deficitKcal : suggestion.maintenanceKcal));
    setProteinTarget(String(suggestion.proteinTargetG));
    notify(
      'success',
      `Vorschlag übernommen (${useDeficit ? 'Defizit' : 'Erhalt'}: ${
        useDeficit ? suggestion.deficitKcal : suggestion.maintenanceKcal
      } kcal, ${suggestion.proteinTargetG} g Protein). Bitte noch speichern.`,
    );
  }

  async function handleExportJson() {
    const snapshot = await exportBackupJson();
    const today = getLocalDateString();
    downloadBlob(
      JSON.stringify(snapshot, null, 2),
      `caltrack-backup-${today}.json`,
      'application/json',
    );
    notify('success', 'JSON-Backup heruntergeladen.');
  }

  async function handleExportFoodCsv() {
    const entries = await foodEntryRepo.listAll();
    const csv = exportFoodEntriesCsv(entries);
    downloadBlob(csv, `caltrack-mahlzeiten-${getLocalDateString()}.csv`, 'text/csv;charset=utf-8');
    notify('success', `CSV mit ${entries.length} Mahlzeiten-Einträgen exportiert.`);
  }

  async function handleExportWeightCsv() {
    const entries = await weightRepo.listAll();
    const csv = exportWeightEntriesCsv(entries);
    downloadBlob(csv, `caltrack-gewicht-${getLocalDateString()}.csv`, 'text/csv;charset=utf-8');
    notify('success', `CSV mit ${entries.length} Gewichtseinträgen exportiert.`);
  }

  async function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const summary = await importBackupJson(parsed, importMode);
      notify(
        'success',
        `Import (${summary.mode === 'replace' ? 'Ersetzen' : 'Zusammenführen'}) erfolgreich: ${summary.foodEntries} Mahlzeiten, ${summary.weightEntries} Gewichte, ${summary.mealTemplates} Vorlagen.`,
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Backup-Datei konnte nicht importiert werden.',
      );
    } finally {
      e.target.value = '';
    }
  }

  async function handleConfirmReset() {
    await resetAllLocalData();
    clearGeminiApiKey();
    setResetStep(0);
    notify('success', 'Alle lokalen Daten wurden vollständig gelöscht.');
  }

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="grid grid-cols-4 rounded-xl bg-slate-200/70 p-1 text-xs font-medium" role="tablist">
        {(
          [
            ['targets', 'Ziele'],
            ['templates', 'Vorlagen'],
            ['data', 'Daten'],
            ['privacy', 'Info'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => {
              setActiveTab(id);
              setStatusMessage(null);
            }}
            className={`rounded-lg py-2 transition-colors ${
              activeTab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {statusMessage && (
        <div
          role={statusMessage.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2 text-xs font-medium ${
            statusMessage.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* TAB: Targets */}
      {activeTab === 'targets' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveTargets}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-900">Tagesziele</h2>

            <div>
              <label htmlFor="target-kcal" className="block text-xs font-medium text-slate-700">
                Kalorienziel (kcal / Tag)
              </label>
              <input
                id="target-kcal"
                type="number"
                min="800"
                max="15000"
                required
                value={kcalTarget}
                onChange={(e) => setKcalTarget(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="target-protein" className="block text-xs font-medium text-slate-700">
                Proteinziel (g / Tag)
              </label>
              <input
                id="target-protein"
                type="number"
                min="30"
                max="500"
                required
                value={proteinTarget}
                onChange={(e) => setProteinTarget(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="target-start-weight" className="block text-xs font-medium text-slate-700">
                Startgewicht (kg, optional)
              </label>
              <input
                id="target-start-weight"
                type="number"
                step="0.1"
                min="20"
                max="400"
                value={startWeight}
                onChange={(e) => setStartWeight(e.target.value)}
                placeholder="z. B. 85.0"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Ziele speichern
            </button>
          </form>

          {/* Local TDEE Helper */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <button
              type="button"
              onClick={() => setShowHelper((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Calculator className="h-4 w-4 text-emerald-600" />
                Lokale Rechenhilfe (optional)
              </span>
              <span className="text-xs text-emerald-700">
                {showHelper ? 'Ausblenden' : 'Öffnen'}
              </span>
            </button>

            {showHelper && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <p className="text-xs text-slate-500">
                  Mifflin-St-Jeor-Schätzung. Alle Angaben bleiben ausschließlich lokal auf diesem
                  Gerät.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-slate-700">
                    Geschlecht
                    <select
                      value={sex}
                      onChange={(e) => setSex(e.target.value as BiologicalSex)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
                    >
                      <option value="male">Männlich</option>
                      <option value="female">Weiblich</option>
                      <option value="diverse">Divers / Neutral</option>
                    </select>
                  </label>
                  <label className="block text-xs text-slate-700">
                    Aktivität
                    <select
                      value={activity}
                      onChange={(e) => setActivity(e.target.value as ActivityLevel)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
                    >
                      <option value="sedentary">Wenig (Büro)</option>
                      <option value="light">Leicht (1–3x Sport)</option>
                      <option value="moderate">Mittel (3–5x Sport)</option>
                      <option value="active">Aktiv (6–7x Sport)</option>
                    </select>
                  </label>
                  <label className="block text-xs text-slate-700">
                    Größe (cm)
                    <input
                      type="number"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="block text-xs text-slate-700">
                    Alter (Jahre)
                    <input
                      type="number"
                      value={ageYears}
                      onChange={(e) => setAgeYears(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyHelper(true)}
                    className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Defizit vorschlagen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyHelper(false)}
                    className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    Erhalt vorschlagen
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: Templates */}
      {activeTab === 'templates' && (
        <TemplatesSection selectedDate={selectedDate} onApplied={onTemplateApplied} />
      )}

      {/* TAB: Data & Backup */}
      {activeTab === 'data' && (
        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Export (Backup &amp; CSV)</h2>
            <p className="text-xs text-slate-500">
              Erstelle regelmäßig ein JSON-Backup. Da alle Daten ausschließlich im Browser liegen,
              schützt ein Backup vor versehentlichem Löschen der Browserdaten.
            </p>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Vollständiges JSON-Backup exportieren
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportFoodCsv()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Mahlzeiten CSV
              </button>
              <button
                type="button"
                onClick={() => void handleExportWeightCsv()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Gewicht CSV
              </button>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">JSON-Backup importieren</h2>

            <div className="flex gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="import-mode"
                  value="replace"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                Ersetzen (Restore)
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="import-mode"
                  value="merge"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                />
                Zusammenführen (Merge)
              </label>
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/40">
              <Upload className="h-4 w-4 text-emerald-600" />
              <span>JSON-Datei auswählen</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportJson(e)}
                className="sr-only"
                data-testid="json-import-input"
              />
            </label>
          </section>

          <section className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4" />
              Gefahrenzone
            </div>
            <p className="text-xs text-rose-700">
              Löscht sämtliche Mahlzeiten, Gewichtseinträge, Favoriten, Vorlagen und Ziele aus
              diesem Browser.
            </p>

            {resetStep === 0 ? (
              <button
                type="button"
                onClick={() => setResetStep(1)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Alle lokalen Daten löschen
              </button>
            ) : (
              <div className="space-y-2 rounded-lg border border-rose-300 bg-white p-3">
                <p className="text-xs font-semibold text-rose-900">
                  Bist du wirklich sicher? Dieser Vorgang kann ohne JSON-Backup nicht rückgängig
                  gemacht werden.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setResetStep(0)}
                    className="rounded-lg border border-slate-300 py-2 text-xs font-medium text-slate-700"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmReset()}
                    className="rounded-lg bg-rose-600 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    Endgültig löschen
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: Privacy & Info */}
      {activeTab === 'privacy' && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 text-xs text-slate-600 leading-relaxed">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            Privacy by Design
          </div>
          <ul className="list-disc pl-4 space-y-1.5">
            <li>
              <strong>100 % lokal:</strong> Alle Mahlzeiten, Gewichte, Ziele, Vorlagen und dein
              Lebensmittel-Cache werden ausschließlich in deiner Browser-Datenbank (IndexedDB)
              gespeichert.
            </li>
            <li>
              <strong>Kein Backend &amp; kein Tracking:</strong> Es gibt keinen Login, keine Cloud,
              keine Analytics-SDKs, keine Crash-Reporter und keine Drittanbieter-Cookies.
            </li>
            <li>
              <strong>Einziger externer Abruf:</strong> Nur wenn du aktiv nach Lebensmitteln suchst,
              wird dein Suchbegriff an die öffentliche API von{' '}
              <a
                href={OFF_ATTRIBUTION_URL}
                target="_blank"
                rel="noreferrer"
                className="underline text-emerald-700"
              >
                Open Food Facts
              </a>{' '}
              gesendet.
            </li>
            <li>
              <strong>Optionale KI-Schätzung (Gemini BYOK):</strong> Nur wenn du freiwillig deinen
              eigenen Gemini-API-Key im Tab <em>Suche → KI (Gemini)</em> hinterlegst und eine
              Schätzung startest, wird deine Mahlzeiten-Beschreibung direkt an die Google Gemini API
              gesendet. Der Key bleibt ausschließlich lokal im Browser und wird nicht in Backups
              exportiert.
            </li>
            <li>
              <strong>Lizenzhinweis (ODbL):</strong> Lebensmitteldaten stammen von Open Food Facts
              und stehen unter der{' '}
              <a
                href={OFF_LICENSE_URL}
                target="_blank"
                rel="noreferrer"
                className="underline text-emerald-700"
              >
                Open Database License (ODbL)
              </a>
              .
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}
