import { round1 } from '../domain/calculations';
import type { CachedFood } from '../domain/types';

export const OFF_SEARCH_PRIMARY_URL = 'https://search.openfoodfacts.org/search';
export const OFF_SEARCH_FALLBACK_URL = 'https://world.openfoodfacts.org/cgi/search.pl';
export const OFF_ATTRIBUTION_URL = 'https://world.openfoodfacts.org/';
export const OFF_LICENSE_URL = 'https://opendatacommons.org/licenses/odbl/1-0/';

export interface RawOffNutriments {
  'energy-kcal_100g'?: number | string;
  'energy-kcal'?: number | string;
  'energy-kj_100g'?: number | string;
  proteins_100g?: number | string;
  carbohydrates_100g?: number | string;
  fat_100g?: number | string;
}

export interface RawOffProduct {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  brands?: string | string[];
  nutriments?: RawOffNutriments;
}

export interface OffSearchItem {
  id: string;
  offCode: string;
  name: string;
  brand?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  isImplausible: boolean;
  plausibilityWarning?: string;
}

export type OffErrorCode = 'offline' | 'timeout' | 'aborted' | 'network' | 'http';

export class OffSearchError extends Error {
  readonly code: OffErrorCode;
  readonly status?: number;

  constructor(code: OffErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'OffSearchError';
    this.code = code;
    this.status = status;
  }
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'));
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function extractBrand(brands: string | string[] | undefined): string | undefined {
  if (!brands) return undefined;
  const first = Array.isArray(brands) ? brands[0] : brands.split(',')[0];
  if (!first) return undefined;
  const cleaned = first.replace(/^[a-z]{2}:/i, '').trim();
  return cleaned || undefined;
}

/**
 * Normalizes a raw Open Food Facts product record into a clean OffSearchItem,
 * flagging implausible nutrition values (e.g. >900 kcal/100g or >100g macro/100g).
 */
export function normalizeOffProduct(raw: RawOffProduct): OffSearchItem | null {
  const rawName = (raw.product_name_de || raw.product_name || '').trim();
  if (!rawName) return null;

  const brand = extractBrand(raw.brands);
  const nutriments = raw.nutriments ?? {};

  let kcal = toFiniteNumber(nutriments['energy-kcal_100g'] ?? nutriments['energy-kcal']);
  if (kcal === undefined) {
    const kj = toFiniteNumber(nutriments['energy-kj_100g']);
    if (kj !== undefined && kj >= 0) {
      kcal = kj / 4.184;
    }
  }

  const protein = toFiniteNumber(nutriments.proteins_100g);
  const carbs = toFiniteNumber(nutriments.carbohydrates_100g);
  const fat = toFiniteNumber(nutriments.fat_100g);

  const warnings: string[] = [];

  if (kcal === undefined || kcal < 0) {
    warnings.push('Kalorienangabe fehlt');
  } else if (kcal > 900) {
    warnings.push('Unplausibel: > 900 kcal pro 100 g');
  }

  if (protein === undefined || protein < 0) {
    warnings.push('Proteinangabe fehlt');
  } else if (protein > 100) {
    warnings.push('Unplausibel: Protein > 100 g/100 g');
  }

  if (carbs !== undefined && (carbs < 0 || carbs > 100)) {
    warnings.push('Unplausible Kohlenhydrate');
  }

  if (fat !== undefined && (fat < 0 || fat > 100)) {
    warnings.push('Unplausible Fettangabe');
  }

  const macroSum =
    (protein !== undefined && protein >= 0 ? protein : 0) +
    (carbs !== undefined && carbs >= 0 ? carbs : 0) +
    (fat !== undefined && fat >= 0 ? fat : 0);
  if (macroSum > 105) {
    warnings.push('Makrosumme > 105 g/100 g');
  }

  const safeKcal = kcal !== undefined && kcal >= 0 ? Math.round(kcal) : 0;
  const safeProtein = protein !== undefined && protein >= 0 ? round1(protein) : 0;
  const safeCarbs = carbs !== undefined && carbs >= 0 ? round1(carbs) : undefined;
  const safeFat = fat !== undefined && fat >= 0 ? round1(fat) : undefined;

  const offCode = raw.code?.trim() || `hash-${simpleHash(`${rawName}|${brand ?? ''}`)}`;

  return {
    id: `off:${offCode}`,
    offCode,
    name: rawName,
    brand,
    kcalPer100g: safeKcal,
    proteinPer100g: safeProtein,
    carbsPer100g: safeCarbs,
    fatPer100g: safeFat,
    isImplausible: warnings.length > 0,
    plausibilityWarning: warnings.length > 0 ? warnings.join(' · ') : undefined,
  };
}

export function offItemToCachedFood(item: OffSearchItem, isFavorite: boolean = false): CachedFood {
  return {
    id: item.id,
    name: item.name,
    brand: item.brand,
    kcalPer100g: item.kcalPer100g,
    proteinPer100g: item.proteinPer100g,
    carbsPer100g: item.carbsPer100g,
    fatPer100g: item.fatPer100g,
    isFavorite,
    lastUsedAt: new Date().toISOString(),
  };
}

export interface OffSearchOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  pageSize?: number;
  fetchImpl?: typeof fetch;
}

function buildPrimarySearchUrl(query: string, pageSize: number): string {
  const params = new URLSearchParams({
    q: query,
    page_size: String(pageSize),
    langs: 'de',
    fields: 'code,product_name,product_name_de,brands,nutriments',
  });
  return `${OFF_SEARCH_PRIMARY_URL}?${params.toString()}`;
}

function buildFallbackSearchUrl(query: string, pageSize: number): string {
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(pageSize),
    fields: 'code,product_name,product_name_de,brands,nutriments',
  });
  return `${OFF_SEARCH_FALLBACK_URL}?${params.toString()}`;
}

function parseSearchPayload(payload: { hits?: RawOffProduct[]; products?: RawOffProduct[] }): OffSearchItem[] {
  const rawList = Array.isArray(payload.hits)
    ? payload.hits
    : Array.isArray(payload.products)
      ? payload.products
      : [];

  const normalized: OffSearchItem[] = [];
  const seenIds = new Set<string>();
  for (const raw of rawList) {
    const item = normalizeOffProduct(raw);
    if (item && !seenIds.has(item.id)) {
      seenIds.add(item.id);
      normalized.push(item);
    }
  }
  return normalized;
}

/**
 * Searches Open Food Facts products via the fast Search-a-licious API
 * (with automatic fallback to legacy cgi/search.pl on 5xx errors),
 * with AbortController support and timeout handling.
 */
export async function searchOpenFoodFacts(
  query: string,
  options: OffSearchOptions = {},
): Promise<OffSearchItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OffSearchError(
      'offline',
      'Offline: Nur lokaler Cache, Favoriten & Vorlagen verfügbar.',
    );
  }

  const timeoutMs = options.timeoutMs ?? 8000;
  const pageSize = options.pageSize ?? 20;
  const fetchFn = options.fetchImpl ?? fetch;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw new OffSearchError('aborted', 'Suche abgebrochen.');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const endpoints = [
    buildPrimarySearchUrl(trimmed, pageSize),
    buildFallbackSearchUrl(trimmed, pageSize),
  ];

  try {
    let lastHttpError: OffSearchError | null = null;

    for (let i = 0; i < endpoints.length; i++) {
      const response = await fetchFn(endpoints[i]!, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.ok) {
        const payload = (await response.json()) as {
          hits?: RawOffProduct[];
          products?: RawOffProduct[];
        };
        return parseSearchPayload(payload);
      }

      lastHttpError = new OffSearchError(
        'http',
        `Open Food Facts antwortete mit Status ${response.status}.`,
        response.status,
      );

      // Retry fallback endpoint only on 5xx server errors or 429 rate limits
      if (response.status < 500 && response.status !== 429) {
        throw lastHttpError;
      }
    }

    throw lastHttpError ?? new OffSearchError('network', 'Open Food Facts derzeit nicht erreichbar.');
  } catch (err) {
    if (err instanceof OffSearchError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new OffSearchError(
          'timeout',
          'Zeitüberschreitung bei Open Food Facts. Bitte erneut versuchen oder lokalen Cache nutzen.',
        );
      }
      throw new OffSearchError('aborted', 'Suche abgebrochen.');
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new OffSearchError(
        'offline',
        'Offline: Nur lokaler Cache, Favoriten & Vorlagen verfügbar.',
      );
    }
    throw new OffSearchError(
      'network',
      'Netzwerkfehler beim Abruf von Open Food Facts. Lokaler Cache bleibt nutzbar.',
    );
  } finally {
    clearTimeout(timerId);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}
