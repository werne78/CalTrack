import { expect, test } from '@playwright/test';

test.describe('CalTrack Local – Core Flows', () => {
  test('adds a manual entry and persists across page reload', async ({ page }) => {
    await page.goto('/');

    // Go to Search -> Manual tab
    await page.getByRole('button', { name: 'Suche' }).click();
    await page.getByRole('tab', { name: 'Manuell' }).click();

    await page.getByLabel(/Bezeichnung/i).fill('Magerquark Bowl');
    await page.getByLabel(/Gramm/i).fill('250');
    await page.getByLabel(/Kalorien/i).fill('240');
    await page.getByLabel(/Protein/i).fill('32');
    await page.getByRole('button', { name: 'Eintrag speichern' }).click();

    // Navigate back to Today
    await page.getByRole('button', { name: 'Heute' }).click();
    await expect(page.getByText('Magerquark Bowl')).toBeVisible();
    await expect(page.getByTestId('remaining-kcal')).toContainText('2010 kcal');

    // Reload browser and confirm IndexedDB persistence
    await page.reload();
    await expect(page.getByText('Magerquark Bowl')).toBeVisible();
    await expect(page.getByTestId('remaining-kcal')).toContainText('2010 kcal');
  });

  test('tracks weight entries and updates 7-day rolling trend & SVG chart', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Gewicht' }).click();

    // Entry 1
    await page.getByLabel('Datum').fill('2026-05-01');
    await page.getByLabel(/Gewicht \(kg\)/i).fill('84.0');
    await page.getByRole('button', { name: 'Gewicht speichern' }).click();
    await expect(page.getByTestId('latest-weight')).toHaveText('84.0 kg');

    // Entry 2
    await page.getByLabel('Datum').fill('2026-05-03');
    await page.getByLabel(/Gewicht \(kg\)/i).fill('83.0');
    await page.getByRole('button', { name: 'Gewicht speichern' }).click();

    await expect(page.getByTestId('latest-weight')).toHaveText('83.0 kg');
    await expect(page.getByTestId('trend-7d-weight')).toHaveText('83.50 kg');
    await expect(page.getByRole('img', { name: /Gewichtsverlauf/i })).toBeVisible();
  });

  test('searches mocked Open Food Facts API and handles API errors gracefully', async ({
    page,
  }) => {
    let shouldFail = false;

    await page.route(/https:\/\/(search|world)\.openfoodfacts\.org\/.*/, async (route) => {
      if (shouldFail) {
        await route.fulfill({ status: 503, body: 'Service Unavailable' });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          hits: [
            {
              code: '40012345',
              product_name_de: 'Bio Skyr Natur',
              brands: ['xx:TestMolkerei'],
              nutriments: {
                'energy-kcal_100g': 65,
                proteins_100g: 11,
                carbohydrates_100g: 4,
                fat_100g: 0.2,
              },
            },
          ],
        }),
      });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Suche' }).click();

    // Successful OFF search
    await page.getByLabel(/Lebensmittel bei Open Food Facts suchen/i).fill('Skyr');
    await page.getByRole('button', { name: 'Suchen' }).click();

    await expect(page.getByText('Bio Skyr Natur')).toBeVisible();
    await page.getByRole('button', { name: 'Wählen' }).click();
    await page.getByLabel(/Menge in Gramm/i).fill('200');
    await expect(page.getByTestId('scaled-preview')).toContainText('130 kcal');
    await page.getByRole('button', { name: /hinzufügen/i }).click();

    // Error / 503 case
    shouldFail = true;
    await page.getByLabel(/Lebensmittel bei Open Food Facts suchen/i).fill('Hafer');
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page.getByRole('alert')).toContainText('Status 503');
  });
});
