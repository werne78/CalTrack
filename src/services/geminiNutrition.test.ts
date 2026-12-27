import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearGeminiApiKey,
  estimateMealWithGemini,
  GeminiNutritionError,
  getGeminiApiKey,
  parseGeminiEstimateJson,
  setGeminiApiKey,
} from './geminiNutrition';

describe('geminiNutrition service', () => {
  afterEach(() => {
    clearGeminiApiKey();
  });

  it('stores, reads, and clears the Gemini API key locally', () => {
    expect(getGeminiApiKey()).toBe('');
    setGeminiApiKey('  AIzaTestKey123  ');
    expect(getGeminiApiKey()).toBe('AIzaTestKey123');
    clearGeminiApiKey();
    expect(getGeminiApiKey()).toBe('');
  });

  it('parses and normalizes structured JSON responses cleanly', () => {
    const res = parseGeminiEstimateJson(
      JSON.stringify({
        items: [
          {
            name: 'Vollkornbrot',
            grams: 99.6,
            kcal: 245.4,
            proteinG: 8.34,
            carbsG: 42.19,
            fatG: 2.11,
            confidence: 'high',
          },
        ],
        note: '2 Scheiben à 50 g angenommen',
      }),
    );

    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toEqual({
      name: 'Vollkornbrot',
      grams: 100,
      kcal: 245,
      proteinG: 8.3,
      carbsG: 42.2,
      fatG: 2.1,
      confidence: 'high',
    });
    expect(res.note).toBe('2 Scheiben à 50 g angenommen');
  });

  it('throws missing_key error when API key is empty', async () => {
    await expect(
      estimateMealWithGemini('2 Eier', { apiKey: '   ' }),
    ).rejects.toMatchObject({
      name: 'GeminiNutritionError',
      code: 'missing_key',
    });
  });

  it('calls Gemini API with x-goog-api-key header and returns parsed items', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      items: [
                        {
                          name: 'Gekochtes Ei',
                          grams: 120,
                          kcal: 186,
                          proteinG: 15.6,
                          carbsG: 1.4,
                          fatG: 13.2,
                          confidence: 'high',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await estimateMealWithGemini('2 gekochte Eier', {
      apiKey: 'AIzaTestKey',
      fetchImpl: mockFetch,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe('Gekochtes Ei');
    expect(result.items[0]?.kcal).toBe(186);

    const [, init] = mockFetch.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIzaTestKey');
  });

  it('maps 403 to invalid_key and 429 to rate_limit', async () => {
    const fetch403 = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Forbidden', { status: 403 }));
    await expect(
      estimateMealWithGemini('Apfel', { apiKey: 'bad', fetchImpl: fetch403 }),
    ).rejects.toMatchObject({ code: 'invalid_key', status: 403 });

    const fetch429 = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Too Many Requests', { status: 429 }));
    await expect(
      estimateMealWithGemini('Apfel', { apiKey: 'ok', fetchImpl: fetch429 }),
    ).rejects.toMatchObject({ code: 'rate_limit', status: 429 });
  });

  it('throws timeout error when Gemini API exceeds timeoutMs', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    await expect(
      estimateMealWithGemini('Döner', {
        apiKey: 'AIzaTestKey',
        fetchImpl: mockFetch,
        timeoutMs: 20,
      }),
    ).rejects.toBeInstanceOf(GeminiNutritionError);
  });
});
