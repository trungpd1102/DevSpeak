import { readFile } from 'node:fs/promises';
import { expect, openCards, test } from './app';

test.describe('given the Settings screen', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('textbox', { name: 'Reminder time' })).toBeVisible();
  });

  test('a_smaller_round_size_changes_the_start_button', async ({ page }) => {
    await page.getByRole('tab', { name: '5', exact: true }).click();

    await openCards(page);

    await expect(page.getByRole('button', { name: /^Start 5 cards/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Just 5 cards' })).toBeHidden();
  });

  test('an_impossible_reminder_time_is_refused', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Reminder time' }).fill('25:99');

    await expect(page.getByText('Use HH:MM, for example 21:00.')).toBeVisible();
  });

  test('a_valid_reminder_time_is_kept_after_a_reload', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Reminder time' }).fill('21:00');

    await page.reload();

    await expect(page.getByRole('textbox', { name: 'Reminder time' })).toHaveValue('21:00');
  });

  test('choosing_vietnamese_changes_the_labels', async ({ page }) => {
    await page.getByRole('tab', { name: 'Tiếng Việt' }).click();

    await expect(page.getByRole('textbox', { name: 'Giờ nhắc học' })).toBeVisible();
  });

  test('export_downloads_all_progress_as_json', async ({ page }) => {
    const download = page.waitForEvent('download');

    await page.getByRole('button', { name: 'Export data' }).click();

    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^devspeak-\d{4}-\d{2}-\d{2}\.json$/);
    const saved: unknown = JSON.parse(await readFile(await file.path(), 'utf-8'));
    expect(saved).toMatchObject({ app: 'DevSpeak' });
    await expect(page.getByText('Data exported.')).toBeVisible();
  });
});
