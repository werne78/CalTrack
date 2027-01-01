import { round1 } from '../domain/calculations';

export const GEMINI_STORAGE_KEY = 'caltrack_gemini_api_key';
export const GEMINI_MODEL_STORAGE_KEY = 'caltrack_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';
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
  usedModel?: string;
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
  const storage = getStorage();
  storage?.removeItem(GEMINI_STORAGE_KEY);
  storage?.removeItem(GEMINI_MODEL_STORAGE_KEY);
}

export function getCachedGeminiModel(): string {
  return getStorage()?.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim() || DEFAULT_GEMINI_MODEL;
}

export function setCachedGeminiModel(model: string): void {
  const storage = getStorage();
  if (!storage) return;
  const trimmed = model.trim();
  if (trimmed) {
    storage.setItem(GEMINI_MODEL_STORAGE_KEY, trimmed);
  }
}

interface RawGeminiModelInfo {
  name?: string;
  supportedGenerationMethods?: string[];
}

function scoreGeminiModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (
    lower.includes('embedding') ||
    lower.includes('tts') ||
    lower.includes('image') ||
    lower.includes('audio') ||
    lower.includes('veo') ||
    lower.includes('robotics') ||
    lower.includes('aqa')
  ) {
    return -1;
  }
  if (!lower.startsWith('gemini-')) return -1;

  let score = 10;
  if (lower.includes('flash')) score += 50;
  if (lower.includes('lite')) score -= 5;
  if (lower.includes('exp') || lower.includes('preview')) score -= 3;
  if (lower.includes('latest')) score += 10;

  const versionMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (versionMatch) {
    const major = Number(versionMatch[1]) || 0;
    const minor = Number(versionMatch[2]) || 0;
    score += major * 10 + minor;
  }
  return score;
}

export interface GeminiKeyCheckResult {
  ok: boolean;
  message: string;
  model?: string;
  availableModelCount?: number;
  latencyMs: number;
}

export async function testGeminiApiKey(
  apiKey: string,
  options: { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<GeminiKeyCheckResult> {
  const startedAt = Date.now();
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: 'Bitte zuerst einen Gemini-API-Key eingeben.',
      latencyMs: 0,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      message: 'Offline – API-Key kann ohne Internetverbindung nicht geprüft werden.',
      latencyMs: 0,
    };
  }

  const timeoutMs = options.timeoutMs ?? 15000;
  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-goog-api-key': trimmed,
      },
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      let detail = '';
      try {
        const errBody = (await response.json()) as { error?: { message?: string } };
        if (errBody.error?.message) detail = ` – ${errBody.error.message}`;
      } catch {
        // ignore non-JSON body
      }

      if (response.status === 400 || response.status === 401 || response.status === 403) {
        return {
          ok: false,
          message: `API-Key ungültig oder nicht berechtigt (Status ${response.status})${detail}`,
          latencyMs,
        };
      }
      if (response.status === 429) {
        return {
          ok: false,
          message: `API-Key erkannt, aber Rate-Limit erreicht (Status 429)${detail}`,
          latencyMs,
        };
      }
      return {
        ok: false,
        message: `Gemini API antwortete mit Status ${response.status}${detail}`,
        latencyMs,
      };
    }

    const payload = (await response.json()) as { models?: RawGeminiModelInfo[] };
    const models = Array.isArray(payload.models) ? payload.models : [];
    const candidates = models
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, '').trim())
      .filter(Boolean)
      .map((id) => ({ id, score: scoreGeminiModel(id) }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score);

    const bestModel = candidates[0]?.id;
    if (bestModel) {
      setCachedGeminiModel(bestModel);
    }

    return {
      ok: true,
      model: bestModel,
      availableModelCount: candidates.length,
      latencyMs,
      message: bestModel
        ? `API-Key gültig (${latencyMs} ms) · Aktives Modell: ${bestModel}`
        : `API-Key gültig (${latencyMs} ms), aber kein passendes Gemini-Modell gefunden.`,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    if (err instanceof DOMException && err.name === 'AbortError' && timedOut) {
      return {
        ok: false,
        message: 'Zeitüberschreitung beim Prüfen des API-Keys (15 s).',
        latencyMs,
      };
    }
    return {
      ok: false,
      message: 'Netzwerkfehler beim Prüfen des API-Keys. Bitte Internetverbindung/Blocker prüfen.',
      latencyMs,
    };
  } finally {
    clearTimeout(timerId);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function discoverGeminiModels(
  apiKey: string,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch; exclude?: string } = {},
): Promise<string[]> {
  const fetchFn = options.fetchImpl ?? fetch;
  const response = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: options.signal,
  });

  if (!response.ok) return [];

  const payload = (await response.json()) as { models?: RawGeminiModelInfo[] };
  const models = Array.isArray(payload.models) ? payload.models : [];

  return models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => (m.name ?? '').replace(/^models\//, '').trim())
    .filter((id) => id && id !== options.exclude)
    .map((id) => ({ id, score: scoreGeminiModel(id) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.id);
}

export async function discoverBestGeminiModel(
  apiKey: string,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch; exclude?: string } = {},
): Promise<string | null> {
  const candidates = await discoverGeminiModels(apiKey, options);
  return candidates[0] ?? null;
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

function buildThinkingConfig(modelId: string): Record<string, unknown> | undefined {
  const lower = modelId.toLowerCase();
  if (lower.includes('gemini-3')) {
    return { thinkingLevel: 'MINIMAL' };
  }
  if (lower.includes('gemini-2.5') || lower.includes('flash-latest')) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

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

  const initialModel = options.model ?? getCachedGeminiModel();
  const timeoutMs = options.timeoutMs ?? 45000;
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

  async function callGenerate(modelId: string, includeThinkingConfig: boolean): Promise<Response> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
    const thinkingConfig = includeThinkingConfig ? buildThinkingConfig(modelId) : undefined;
    const generationConfig: Record<string, unknown> = {
      temperature: 0.2,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    };
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }

    return fetchFn(url, {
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
        generationConfig,
      }),
      signal: controller.signal,
    });
  }

  async function callWithThinkingFallback(modelId: string): Promise<Response> {
    const first = await callGenerate(modelId, true);
    if (first.status === 400 && buildThinkingConfig(modelId)) {
      return callGenerate(modelId, false);
    }
    return first;
  }

  try {
    let activeModel = initialModel;
    let response = await callWithThinkingFallback(activeModel);
    let triedFallbackCount = 0;

    // On 404 (retired model), 503 (high demand), or 429 (model rate limit), try alternative models available to this key
    if (
      (response.status === 404 || response.status === 503 || response.status === 429) &&
      !options.model
    ) {
      const initialStatus = response.status;
      const alternatives = await discoverGeminiModels(apiKey, {
        signal: controller.signal,
        fetchImpl: fetchFn,
        exclude: activeModel,
      });

      for (const altModel of alternatives.slice(0, 3)) {
        triedFallbackCount += 1;
        activeModel = altModel;
        response = await callWithThinkingFallback(altModel);
        if (response.ok) {
          if (initialStatus === 404) {
            setCachedGeminiModel(altModel);
          }
          break;
        }
        if (response.status !== 404 && response.status !== 503 && response.status !== 429) {
          break;
        }
      }
    }

    if (!response.ok) {
      let detail = '';
      try {
        const errBody = (await response.json()) as { error?: { message?: string } };
        if (errBody.error?.message) {
          detail = ` (${errBody.error.message})`;
        }
      } catch {
        // ignore non-JSON error body
      }

      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new GeminiNutritionError(
          'invalid_key',
          `Gemini-API-Key ungültig oder nicht berechtigt (Status ${response.status})${detail}`,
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
      if (response.status === 503) {
        const triedHint =
          triedFallbackCount > 0 ? ` (${triedFallbackCount + 1} Modelle geprüft)` : '';
        throw new GeminiNutritionError(
          'http',
          `Die Gemini-Server sind aktuell überlastet (503 High Demand${triedHint}). Bitte in 1–2 Minuten erneut versuchen oder Suche/Manuell nutzen.`,
          503,
        );
      }
      throw new GeminiNutritionError(
        'http',
        `Gemini API antwortete mit Status ${response.status} für Modell „${activeModel}“${detail}`,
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

    const estimate = parseGeminiEstimateJson(rawText);
    return { ...estimate, usedModel: activeModel };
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
