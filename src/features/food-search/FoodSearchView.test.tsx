import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedFoodRepo, foodEntryRepo, resetAllLocalData } from '../../db/repositories';
import { clearGeminiApiKey } from '../../services/geminiNutrition';
import { FoodSearchView } from './FoodSearchView';

describe('FoodSearchView component', () => {
  beforeEach(async () => {
    await resetAllLocalData();
    clearGeminiApiKey();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearGeminiApiKey();
  });

  it('displays offline banner when offline', () => {
    render(
      <FoodSearchView
        selectedDate="2026-05-10"
        selectedMeal="breakfast"
        onChangeMeal={() => {}}
        isOnline={false}
      />,
    );

    expect(screen.getByText(/Offline-Modus aktiv/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Nur lokaler Cache, Favoriten, Vorlagen & manuelle Eingabe verfügbar/i),
    ).toBeInTheDocument();
  });

  it('saves a manual food entry into IndexedDB', async () => {
    const user = userEvent.setup();
    render(
      <FoodSearchView
        selectedDate="2026-05-10"
        selectedMeal="lunch"
        onChangeMeal={() => {}}
        isOnline={true}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Manuell' }));
    await user.type(screen.getByLabelText(/Bezeichnung/i), 'Lachs mit Brokkoli');
    await user.clear(screen.getByLabelText(/Gramm/i));
    await user.type(screen.getByLabelText(/Gramm/i), '300');
    await user.type(screen.getByLabelText(/Kalorien/i), '520');
    await user.type(screen.getByLabelText(/Protein/i), '42');
    await user.click(screen.getByRole('button', { name: /Eintrag speichern/i }));

    await waitFor(async () => {
      const entries = await foodEntryRepo.listByDate('2026-05-10');
      expect(entries).toHaveLength(1);
      expect(entries[0]?.name).toBe('Lachs mit Brokkoli');
      expect(entries[0]?.kcal).toBe(520);
      expect(entries[0]?.proteinG).toBe(42);
    });
  });

  it('scales cached food nutrients dynamically by grams', async () => {
    await cachedFoodRepo.upsert({
      id: 'off:111',
      name: 'Skyr Natur',
      kcalPer100g: 60,
      proteinPer100g: 11,
      isFavorite: false,
    });

    const user = userEvent.setup();
    render(
      <FoodSearchView
        selectedDate="2026-05-10"
        selectedMeal="breakfast"
        onChangeMeal={() => {}}
        isOnline={false}
      />,
    );

    const itemButton = await screen.findByText('Skyr Natur');
    await user.click(itemButton);

    const gramsInput = screen.getByLabelText(/Menge in Gramm/i);
    await user.clear(gramsInput);
    await user.type(gramsInput, '250');

    const preview = screen.getByTestId('scaled-preview');
    expect(preview).toHaveTextContent('150 kcal');
    expect(preview).toHaveTextContent('27.5 g');
  });

  it('supports BYOK Gemini estimation and saves reviewed items with source "ai"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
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
                          name: 'Vollkornbrot',
                          grams: 100,
                          kcal: 240,
                          proteinG: 8.5,
                          carbsG: 42,
                          fatG: 2,
                          confidence: 'high',
                        },
                      ],
                      note: '2 Scheiben angenommen',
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

    const user = userEvent.setup();
    render(
      <FoodSearchView
        selectedDate="2026-05-10"
        selectedMeal="breakfast"
        onChangeMeal={() => {}}
        isOnline={true}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'KI (Gemini)' }));
    await user.type(screen.getByLabelText(/Gemini API-Key/i), 'AIzaFakeKey123');
    await user.click(screen.getByRole('button', { name: /Key lokal speichern/i }));

    await user.type(screen.getByLabelText(/Mahlzeit beschreiben/i), '2 Scheiben Vollkornbrot');
    await user.click(screen.getByRole('button', { name: /Mit Gemini schätzen/i }));

    const review = await screen.findByTestId('ai-estimate-review');
    expect(review).toHaveTextContent('Gesamt: 240 kcal · 8.5 g P');

    await user.click(screen.getByRole('button', { name: /Zu Frühstück hinzufügen/i }));

    await waitFor(async () => {
      const entries = await foodEntryRepo.listByDate('2026-05-10');
      expect(entries).toHaveLength(1);
      expect(entries[0]?.name).toBe('Vollkornbrot');
      expect(entries[0]?.source).toBe('ai');
      expect(entries[0]?.kcal).toBe(240);
    });
  });
});
