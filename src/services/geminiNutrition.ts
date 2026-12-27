import { round1 } from '../domain/calculations';

export const GEMINI_STORAGE_KEY = 'caltrack_gemini_api_key';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_API_KEY_URL = 'https://aistudio.google.com/apikey';

export type GeminiConfidence = 'high' | 'medium' | 'low';

export interface EstimatedFoodItem {
  name: string;
  grams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: GeminiConfidence;
}

export interface GeminiNutritionEstimate {
  items: EstimatedFoodItem[];
  note?: string;
}

export type GeminiErrorCode =
  | 'missing_key'
  | 'offline'
  | 'invalid_key'
  | 'rate_limit'
  | 'timeout'
  | 'aborted'
  | 'http'
  | 'network'
  | 'parse';

export class GeminiNutritionError extends Error {
  readonly code: GeminiErrorCode;
  readonly status?: number;

  constructor(code: GeminiErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GeminiNutritionError';
    this.code = code;
    this.status = status;
  }
}

function getStorage(): Storage | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getGeminiApiKey(): string {
  return getStorage()?.getItem(GEMINI_STORAGE_KEY)?.trim() ?? '';
}

export function setGeminiApiKey(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  const trimmed = key.trim();
  if (trimmed) {
    storage.setItem(GEMINI_STORAGE_KEY, trimmed);
  } else {
    storage.removeItem(GEMINI_STORAGE_KEY);
  }
}

export function clearGeminiApiKey(): void {
  getStorage()?.removeItem(GEMINI_STORAGE_KEY);
}

interface RawGeminiItem {
  name?: unknown;
  grams?: unknown;
  kcal?: unknown;
  proteinG?: unknown;
  carbsG?: unknown;
  fatG?: unknown;
  confidence?: unknown;
}

interface RawGeminiEstimate {
  items?: unknown;
  note?: unknown;
}

function toSafeNumber(val: unknown, fallback: number = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

function toConfidence(val: unknown): GeminiConfidence {
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return 'medium';
}

export function parseGeminiEstimateJson(text: string): GeminiNutritionEstimate {
  let parsed: RawGeminiEstimate;
  try {
    parsed = JSON.parse(text) as RawGeminiEstimate;
  } catch {
    throw new GeminiNutritionError(
      'parse',
      'Die Antwort von Gemini konnte nicht als JSON gelesen werden. Bitte erneut versuchen.',
    );
  }

  if (!parsed || !Array.isArray(parsed.items)) {
    throw new GeminiNutritionError(
      'parse',
      'Gemini lieferte keine gültige Lebensmittelliste zurück.',
    );
  }

  const items: EstimatedFoodItem[] = [];
  for (const raw of parsed.items as RawGeminiItem[]) {
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) continue;
    items.push({
      name,
      grams: Math.max(1, Math.round(toSafeNumber(raw.grams, 100))),
      kcal: Math.round(toSafeNumber(raw.kcal, 0)),
      proteinG: round1(toSafeNumber(raw.proteinG, 0)),
      carbsG: round1(toSafeNumber(raw.carbsG, 0)),
      fatG: round1(toSafeNumber(raw.fatG, 0)),
      confidence: toConfidence(raw.confidence),
    });
  }

  if (items.length === 0) {
    throw new GeminiNutritionError(
      'parse',
      'Es konnten keine Lebensmittel aus der Beschreibung erkannt werden.',
    );
  }

  const note =
    typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim() : undefined;

  return { items, note };
}

export interface EstimateNutritionOptions {
  apiKey: string;
  model?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          grams: { type: 'NUMBER' },
          kcal: { type: 'NUMBER' },
          proteinG: { type: 'NUMBER' },
          carbsG: { type: 'NUMBER' },
          fatG: { type: 'NUMBER' },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        },
        required: ['name', 'grams', 'kcal', 'proteinG', 'carbsG', 'fatG', 'confidence'],
      },
    },
    note: { type: 'STRING' },
  },
  required: ['items'],
};

const SYSTEM_PROMPT =
  'Du bist ein präziser Ernährungs-Assistent für eine deutsche Kalorien-Tracker-App. ' +
  'Zerlege die Beschreibung einer Mahlzeit in sinnvolle Einzelpositionen mit realistischen Portionsgrößen in Gramm (g) sowie Kalorien (kcal), Protein (proteinG), Kohlenhydraten (carbsG) und Fett (fatG) für die jeweilige Gesamtportion (nicht pro 100g, außer es wurden 100g genannt). ' +
  'Verwende deutsche Lebensmittelnamen und gib bei Bedarf eine sehr kurze deutsche Notiz (note) zu getroffenen Portionsannahmen an.';

export async function estimateMealWithGemini(
  description: string,
  options: EstimateNutritionOptions,
): Promise<GeminiNutritionEstimate> {
  const trimmed = description.trim();
  if (trimmed.length < 2) {
    throw new GeminiNutritionError('parse', 'Bitte beschreibe deine Mahlzeit etwas genauer.');
  }

  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new GeminiNutritionError(
      'missing_key',
      'Kein Gemini-API-Key hinterlegt. Bitte trage deinen eigenen Key ein.',
    );
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new GeminiNutritionError(
      'offline',
      'Offline: KI-Schätzung benötigt eine Internetverbindung. Lokaler Cache & Vorlagen bleiben nutzbar.',
    );
  }

  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? 15000;
  const fetchFn = options.fetchImpl ?? fetch;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw new GeminiNutritionError('aborted', 'Anfrage abgebrochen.');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: trimmed }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new GeminiNutritionError(
          'invalid_key',
          `Gemini-API-Key ungültig oder nicht berechtigt (Status ${response.status}). Bitte Key prüfen.`,
          response.status,
        );
      }
      if (response.status === 429) {
        throw new GeminiNutritionError(
          'rate_limit',
          'Gemini Free-Tier-Limit kurzzeitig erreicht (Status 429). Bitte kurz warten und erneut versuchen.',
          429,
        );
      }
      throw new GeminiNutritionError(
        'http',
        `Gemini API antwortete mit Status ${response.status}.`,
        response.status,
      );
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new GeminiNutritionError(
        'parse',
        'Gemini hat keine auswertbare Antwort zurückgegeben.',
      );
    }

    return parseGeminiEstimateJson(rawText);
  } catch (err) {
    if (err instanceof GeminiNutritionError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new GeminiNutritionError(
          'timeout',
          'Zeitüberschreitung bei der Gemini API. Bitte erneut versuchen.',
        );
      }
      throw new GeminiNutritionError('aborted', 'Anfrage abgebrochen.');
    }
    throw new GeminiNutritionError(
      'network',
      'Netzwerkfehler beim Abruf der Gemini API. Bitte Verbindung prüfen.',
    );
  } finally {
    clearTimeout(timerId);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}
