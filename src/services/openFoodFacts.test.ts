import { describe, expect, it, vi } from 'vitest';
import {
  normalizeOffProduct,
  OffSearchError,
  searchOpenFoodFacts,
} from './openFoodFacts';
import { RAW_OFF_PRODUCTS } from '../test/fixtures';

describe('openFoodFacts service', () => {
  it('normalizes valid Open Food Facts products cleanly', () => {
    const item = normalizeOffProduct(RAW_OFF_PRODUCTS[0]!);
    expect(item).not.toBeNull();
    expect(item?.id).toBe('off:4001234567890');
    expect(item?.name).toBe('Skyr Natur');
    expect(item?.brand).toBe('Arla');
    expect(item?.kcalPer100g).toBe(63);
    expect(item?.proteinPer100g).toBe(11);
    expect(item?.isImplausible).toBe(false);
  });

  it('converts kJ to kcal when energy-kcal_100g is missing', () => {
    const item = normalizeOffProduct({
      code: '1234',
      product_name: 'Joghurt',
      nutriments: {
        'energy-kj_100g': 418.4,
        proteins_100g: 5,
      },
    });
    expect(item?.kcalPer100g).toBe(100);
    expect(item?.isImplausible).toBe(false);
  });

  it('flags implausible products (>900 kcal/100g or >100g fat)', () => {
    const item = normalizeOffProduct(RAW_OFF_PRODUCTS[1]!);
    expect(item?.isImplausible).toBe(true);
    expect(item?.plausibilityWarning).toContain('> 900 kcal');
  });

  it('returns null for products without a name', () => {
    expect(normalizeOffProduct({ code: '000' })).toBeNull();
  });

  it('fetches and normalizes products from mocked fetch', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ products: RAW_OFF_PRODUCTS }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const results = await searchOpenFoodFacts('Skyr', { fetchImpl: mockFetch });
    expect(results).toHaveLength(2);
    expect(results[0]?.name).toBe('Skyr Natur');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('throws OffSearchError with code "http" on non-200 response', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Service Unavailable', { status: 503 }),
    );

    await expect(searchOpenFoodFacts('Skyr', { fetchImpl: mockFetch })).rejects.toMatchObject({
      name: 'OffSearchError',
      code: 'http',
      status: 503,
    });
  });

  it('throws OffSearchError with code "timeout" when request exceeds timeoutMs', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    await expect(
      searchOpenFoodFacts('Skyr', { fetchImpl: mockFetch, timeoutMs: 20 }),
    ).rejects.toBeInstanceOf(OffSearchError);

    await expect(
      searchOpenFoodFacts('Skyr', { fetchImpl: mockFetch, timeoutMs: 20 }),
    ).rejects.toMatchObject({ code: 'timeout' });
  });
});
