import { round1 } from '../domain/calculations';

export const GEMINI_STORAGE_KEY = 'caltrack_gemini_api_key';
export const GEMINI_MODEL_STORAGE_KEY = 'caltrack_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash-lite';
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

const EXCLUDED_MODEL_FRAGMENTS = [
  'embedding',
  'tts',
  'image',
  'audio',
  'veo',
  'imagen',
  'robotics',
  'aqa',
  'live',
  'computer-use',
  'customtools',
  'deep-research',
  'thinking',
  'vision',
  'learnlm',
];

export function scoreGeminiModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (!lower.startsWith('gemini-')) return -1;
  if (EXCLUDED_MODEL_FRAGMENTS.some((frag) => lower.includes(frag))) return -1;

  let score = 20;
  // Prefer fast Flash and Flash-Lite models for low-latency mobile nutrition lookup
  if (lower.includes('flash')) score += 60;
  if (lower.includes('lite')) score += 10; // flash-lite is fastest & least congested on free tier
  if (lower.includes('pro')) score -= 15;

  // Strongly prefer stable GA releases over preview/experimental models (often 503/slow)
  if (lower.includes('preview') || lower.includes('exp')) score -= 45;
  if (lower.includes('latest')) score += 5;

  const versionMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (versionMatch) {
    const major = Number(versionMatch[1]) || 0;
    const minor = Number(versionMatch[2]) || 0;
    score += major * 8 + minor;
  }
  return score;
}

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

async function fetchWithAttemptTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: Omit<RequestInit, 'signal'>,
  attemptTimeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<{ response: Response; timedOut: boolean }> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, attemptTimeoutMs);

  try {
    const response = await fetchFn(url, { ...init, signal: controller.signal });
    return { response, timedOut };
  } catch (err) {
    if (timedOut) {
      throw new GeminiNutritionError('timeout', 'Timeout');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function discoverGeminiModels(
  apiKey: string,
  options: { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch; exclude?: string } = {},
): Promise<string[]> {
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const { response } = await fetchWithAttemptTimeout(
      fetchFn,
      'https://generativelanguage.googleapis.com/v1beta/models',
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-goog-api-key': apiKey,
        },
      },
      options.timeoutMs ?? 8000,
      options.signal,
    );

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
  } catch {
    return [];
  }
}

export interface GeminiKeyCheckResult {
  ok: boolean;
  message: string;
  model?: string;
  availableModels?: string[];
  latencyMs: number;
}

/**
 * Checks a Gemini API key in two steps:
 * 1) Lists available models via GET /v1beta/models
 * 2) Runs a tiny real generateContent ping against the fastest stable model(s)
 *    and caches the first working model.
 */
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

  const perStepTimeout = options.timeoutMs ?? 10000;
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const { response } = await fetchWithAttemptTimeout(
      fetchFn,
      'https://generativelanguage.googleapis.com/v1beta/models',
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-goog-api-key': trimmed,
        },
      },
      perStepTimeout,
      options.signal,
    );

    if (!response.ok) {
      const latencyMs = Date.now() - startedAt;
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
      return {
        ok: false,
        message: `Gemini API antwortete mit Status ${response.status}${detail}`,
        latencyMs,
      };
    }

    const payload = (await response.json()) as { models?: RawGeminiModelInfo[] };
    const models = Array.isArray(payload.models) ? payload.models : [];
    const availableModels = models
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, '').trim())
      .filter(Boolean)
      .map((id) => ({ id, score: scoreGeminiModel(id) }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.id);

    if (availableModels.length === 0) {
      return {
        ok: false,
        message: 'API-Key gültig, aber kein kompatibles Gemini-Textmodell gefunden.',
        latencyMs: Date.now() - startedAt,
      };
    }

    // Step 2: Live generateContent ping against top 3 fast models
    const diagnostics: string[] = [];
    for (const candidate of availableModels.slice(0, 3)) {
      const pingStart = Date.now();
      const thinkingConfig = buildThinkingConfig(candidate);
      const generationConfig: Record<string, unknown> = {
        maxOutputTokens: 16,
        temperature: 0,
      };
      if (thinkingConfig) generationConfig.thinkingConfig = thinkingConfig;

      try {
        const pingUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent`;
        let { response: pingRes } = await fetchWithAttemptTimeout(
          fetchFn,
          pingUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': trimmed,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'Antworte nur mit OK' }] }],
              generationConfig,
            }),
          },
          perStepTimeout,
          options.signal,
        );

        if (pingRes.status === 400 && thinkingConfig) {
          ({ response: pingRes } = await fetchWithAttemptTimeout(
            fetchFn,
            pingUrl,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': trimmed,
              },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: 'Antworte nur mit OK' }] }],
                generationConfig: { maxOutputTokens: 16, temperature: 0 },
              }),
            },
            perStepTimeout,
            options.signal,
          ));
        }

        if (pingRes.ok) {
          setCachedGeminiModel(candidate);
          const pingMs = Date.now() - pingStart;
          return {
            ok: true,
            model: candidate,
            availableModels: availableModels.slice(0, 8),
            latencyMs: pingMs,
            message: `Key & Live-Test OK (${pingMs} ms) · Aktives Modell: ${candidate}`,
          };
        }

        diagnostics.push(`${candidate}: HTTP ${pingRes.status}`);
      } catch (err) {
        if (err instanceof GeminiNutritionError && err.code === 'timeout') {
          diagnostics.push(`${candidate}: Timeout`);
        } else {
          diagnostics.push(`${candidate}: Netzwerkfehler`);
        }
      }
    }

    return {
      ok: false,
      availableModels: availableModels.slice(0, 8),
      latencyMs: Date.now() - startedAt,
      message: `API-Key ist gültig, aber kein Modell hat rechtzeitig geantwortet (${diagnostics.join(' · ')}).`,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    if (err instanceof GeminiNutritionError && err.code === 'timeout') {
      return {
        ok: false,
        message: 'Zeitüberschreitung beim Prüfen des API-Keys.',
        latencyMs,
      };
    }
    return {
      ok: false,
      message: 'Netzwerkfehler beim Prüfen des API-Keys. Bitte Internetverbindung/Blocker prüfen.',
      latencyMs,
    };
  }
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

  const initialModel = options.model ?? getCachedGeminiModel();
  // Per-model attempt timeout (12s) so a stalled model fails fast and falls back cleanly
  const perAttemptTimeoutMs = options.timeoutMs ?? 12000;
  const fetchFn = options.fetchImpl ?? fetch;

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

    const { response } = await fetchWithAttemptTimeout(
      fetchFn,
      url,
      {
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
      },
      perAttemptTimeoutMs,
      options.signal,
    );
    return response;
  }

  async function callWithThinkingFallback(modelId: string): Promise<Response> {
    const first = await callGenerate(modelId, true);
    if (first.status === 400 && buildThinkingConfig(modelId)) {
      return callGenerate(modelId, false);
    }
    return first;
  }

  const diagnostics: string[] = [];
  let lastStatus: number | undefined;
  let lastDetail = '';
  let hadTimeout = false;

  async function tryModel(modelId: string): Promise<GeminiNutritionEstimate | null> {
    try {
      const response = await callWithThinkingFallback(modelId);
      if (response.ok) {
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
        return { ...estimate, usedModel: modelId };
      }

      lastStatus = response.status;
      lastDetail = '';
      try {
        const errBody = (await response.json()) as { error?: { message?: string } };
        if (errBody.error?.message) lastDetail = errBody.error.message;
      } catch {
        // ignore non-JSON body
      }

      diagnostics.push(`${modelId}: HTTP ${response.status}`);

      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new GeminiNutritionError(
          'invalid_key',
          `Gemini-API-Key ungültig oder nicht berechtigt (Status ${response.status})${lastDetail ? ` (${lastDetail})` : ''}`,
          response.status,
        );
      }

      if (response.status === 404 || response.status === 429 || response.status === 503) {
        return null;
      }

      throw new GeminiNutritionError(
        'http',
        `Gemini API antwortete mit Status ${response.status} (${modelId})${lastDetail ? `: ${lastDetail}` : ''}`,
        response.status,
      );
    } catch (err) {
      if (err instanceof GeminiNutritionError) {
        if (err.code === 'timeout') {
          hadTimeout = true;
          diagnostics.push(`${modelId}: Timeout`);
          return null;
        }
        throw err;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new GeminiNutritionError('aborted', 'Anfrage abgebrochen.');
      }
      throw new GeminiNutritionError(
        'network',
        'Netzwerkfehler beim Abruf der Gemini API. Bitte Verbindung prüfen.',
      );
    }
  }

  // 1. Try initial/cached model
  const firstResult = await tryModel(initialModel);
  if (firstResult) return firstResult;

  // 2. If failed due to 404/429/503/timeout and no explicit model was forced, try up to 3 alternative models
  if (!options.model) {
    const alternatives = await discoverGeminiModels(apiKey, {
      signal: options.signal,
      timeoutMs: Math.min(8000, perAttemptTimeoutMs),
      fetchImpl: fetchFn,
      exclude: initialModel,
    });

    for (const altModel of alternatives.slice(0, 3)) {
      const altResult = await tryModel(altModel);
      if (altResult) {
        setCachedGeminiModel(altModel);
        return altResult;
      }
    }
  }

  const trace = diagnostics.length > 0 ? ` [${diagnostics.join(' · ')}]` : '';

  if (lastStatus === 503) {
    throw new GeminiNutritionError(
      'http',
      `Gemini ist aktuell überlastet (503 High Demand)${trace}. Bitte kurz warten oder Suche/Manuell nutzen.`,
      503,
    );
  }
  if (lastStatus === 429) {
    throw new GeminiNutritionError(
      'rate_limit',
      `Gemini Free-Tier-Limit erreicht (429)${trace}. Bitte kurz warten und erneut versuchen.`,
      429,
    );
  }
  if (hadTimeout) {
    throw new GeminiNutritionError(
      'timeout',
      `Zeitüberschreitung bei der Gemini API${trace}. Tipp: Unter „API-Key verwalten“ auf „Key testen“ klicken, um das schnellste verfügbare Modell zu wählen.`,
    );
  }

  throw new GeminiNutritionError(
    'http',
    `Gemini API nicht verfügbar${trace}${lastDetail ? ` (${lastDetail})` : ''}.`,
    lastStatus,
  );
}
