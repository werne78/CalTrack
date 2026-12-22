import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';

test.describe('CalTrack Local – Backup, Reset & Restore', () => {
  test('exports JSON, resets all local data, and restores losslessly', async ({ page }) => {
    await page.goto('/');

    // 1. Add a manual meal entry
    await page.getByRole('button', { name: 'Suche' }).click();
    await page.getByRole('tab', { name: 'Manuell' }).click();
    await page.getByLabel(/Bezeichnung/i).fill('Protein Shake');
    await page.getByLabel(/Gramm/i).fill('300');
    await page.getByLabel(/Kalorien/i).fill('210');
    await page.getByLabel(/Protein/i).fill('30');
    await page.getByRole('button', { name: 'Eintrag speichern' }).click();

    // 2. Add a weight entry
    await page.getByRole('button', { name: 'Gewicht' }).click();
    await page.getByLabel('Datum').fill('2026-05-10');
    await page.getByLabel(/Gewicht \(kg\)/i).fill('81.5');
    await page.getByRole('button', { name: 'Gewicht speichern' }).click();

    // 3. Export JSON backup
    await page.getByRole('button', { name: 'Mehr' }).click();
    await page.getByRole('tab', { name: 'Daten' }).click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Vollständiges JSON-Backup exportieren/i }).click();
    const download = await downloadPromise;
    const backupPath = await download.path();
    expect(backupPath).toBeTruthy();

    const exportedRaw = await fs.readFile(backupPath!, 'utf-8');
    const parsed = JSON.parse(exportedRaw) as {
      app: string;
      data: { foodEntries: unknown[]; weightEntries: unknown[] };
    };
    expect(parsed.app).toBe('CalTrack Local');
    expect(parsed.data.foodEntries).toHaveLength(1);
    expect(parsed.data.weightEntries).toHaveLength(1);

    // 4. Full Reset (double confirmation)
    await page.getByRole('button', { name: 'Alle lokalen Daten löschen' }).click();
    await page.getByRole('button', { name: 'Endgültig löschen' }).click();
    await expect(page.getByText(/vollständig gelöscht/i)).toBeVisible();

    // Verify Today is empty
    await page.getByRole('button', { name: 'Heute' }).click();
    await expect(page.getByText('Protein Shake')).not.toBeVisible();

    // 5. Re-import exported JSON
    await page.getByRole('button', { name: 'Mehr' }).click();
    await page.getByRole('tab', { name: 'Daten' }).click();
    await page.getByTestId('json-import-input').setInputFiles(backupPath!);
    await expect(page.getByText(/Import \(Ersetzen\) erfolgreich/i)).toBeVisible();

    // 6. Verify food entry & weight entry are back
    await page.getByRole('button', { name: 'Heute' }).click();
    await expect(page.getByText('Protein Shake')).toBeVisible();

    await page.getByRole('button', { name: 'Gewicht' }).click();
    await expect(page.getByTestId('latest-weight')).toHaveText('81.5 kg');
  });
});
