import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, openCards, test } from './app';

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/** The colour of the screen itself: the first painted element under the left edge, where no card covers it. */
const screenColour = (page: Page) =>
  page.evaluate((transparent) => {
    const stack = document.elementsFromPoint(4, 400).map((element) => getComputedStyle(element).backgroundColor);
    return stack.find((colour) => colour !== transparent) ?? transparent;
  }, TRANSPARENT);

const GALAXY_LIGHT_BG = 'rgb(243, 240, 255)';
const GALAXY_DARK_BG = 'rgb(15, 11, 38)';
const OCEAN_LIGHT_BG = 'rgb(231, 244, 253)';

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

  test('the_look_starts_as_galaxy_following_the_phone', async ({ page }) => {
    await expect(page.getByRole('radio', { name: 'Galaxy' })).toBeChecked();
    await expect(page.getByRole('tab', { name: 'Phone' })).toHaveAttribute('aria-selected', 'true');
    expect(await screenColour(page)).toBe(GALAXY_LIGHT_BG);
  });

  test('dark_paints_the_screen_dark', async ({ page }) => {
    await page.getByRole('tab', { name: 'Dark' }).click();

    await expect.poll(() => screenColour(page)).toBe(GALAXY_DARK_BG);
  });

  test('a_chosen_colour_is_used_and_kept_after_a_reload', async ({ page }) => {
    // Given
    await page.getByRole('radio', { name: 'Ocean' }).click();

    // When
    await page.reload();

    // Then
    await expect(page.getByRole('radio', { name: 'Ocean' })).toBeChecked();
    await expect.poll(() => screenColour(page)).toBe(OCEAN_LIGHT_BG);
  });
});

test.describe('given a phone in dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('following_the_phone_gives_dark_colours', async ({ page }) => {
    await page.goto('/settings');

    await expect.poll(() => screenColour(page)).toBe(GALAXY_DARK_BG);
  });

  test('light_stays_light', async ({ page }) => {
    // Given
    await page.goto('/settings');

    // When
    await page.getByRole('tab', { name: 'Light' }).click();

    // Then
    await expect.poll(() => screenColour(page)).toBe(GALAXY_LIGHT_BG);
  });
});
