import type { Page } from '@playwright/test';
import { expect, openCards, playRound, test } from './app';

const STORAGE_KEY = 'devspeak.v1';

/** What M1 saved: an own card in `custom`, with no owner or update time. */
const M1_SAVE = {
  srs: {},
  custom: [{ id: 'mine-1734500000000', topic: 'mine', vi: 'Nhờ đồng nghiệp xem PR gấp', en: 'Could you take a quick look at my PR?', note: '' }],
  days: {},
  recordings: [],
  settings: { lang: 'en', roundSize: 20, reminderAt: null },
};

async function startWithSave(page: Page, save: unknown): Promise<void> {
  await page.goto('/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(save)]);
}

async function addCard(page: Page, en: string, vi: string): Promise<void> {
  await page.getByRole('textbox', { name: 'English sentence' }).fill(en);
  await page.getByRole('textbox', { name: 'Situation in Vietnamese' }).fill(vi);
  await page.getByRole('button', { name: 'Save card' }).click();
}

const savedCard = (page: Page, en: string) => page.getByText(en, { exact: true });

test.describe('given a card saved before the update', () => {
  test.beforeEach(async ({ page }) => {
    await startWithSave(page, M1_SAVE);
  });

  test('it_is_still_listed_in_my_cards', async ({ page }) => {
    await page.goto('/my-cards');

    await expect(page.getByText('1 card saved')).toBeVisible();
    await expect(savedCard(page, M1_SAVE.custom[0].en)).toBeVisible();
  });

  test('it_is_the_first_card_of_the_next_round', async ({ page }) => {
    await openCards(page);

    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    await expect(page.getByText(M1_SAVE.custom[0].vi, { exact: true }).first()).toBeVisible();
  });
});

test.describe('given My cards', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/my-cards');
    await expect(page.getByRole('button', { name: 'Save card' })).toBeVisible();
  });

  test('a_deleted_card_stays_deleted_after_a_reload', async ({ page }) => {
    // Given
    await addCard(page, 'Ship it', 'Đồng ý cho merge');
    await addCard(page, 'Let me check', 'Xin thời gian kiểm tra');
    await page.getByRole('button', { name: 'Delete card Ship it' }).click();
    await page.getByRole('button', { name: 'Delete for good' }).click();

    // When
    await page.reload();

    // Then
    await expect(page.getByText('1 card saved')).toBeVisible();
    await expect(savedCard(page, 'Let me check')).toBeVisible();
    await expect(savedCard(page, 'Ship it')).toBeHidden();
  });
});

test.describe('given a saved card', () => {
  test('an_edit_is_kept_after_a_reload', async ({ page }) => {
    // Given
    await page.goto('/my-cards');
    await addCard(page, 'Ship it', 'Đồng ý cho merge');
    await page.getByRole('button', { name: 'Edit card Ship it' }).click();
    await page.getByRole('textbox', { name: 'English sentence' }).last().fill('Ship it!');
    await page.getByRole('button', { name: 'Save changes' }).click();

    // When
    await page.reload();

    // Then
    await expect(savedCard(page, 'Ship it!')).toBeVisible();
    await expect(savedCard(page, 'Ship it')).toBeHidden();
  });
});

test.describe('given a finished round', () => {
  test('its_grades_are_still_there_after_a_reload', async ({ page }) => {
    // Given
    await openCards(page);
    await page.getByRole('button', { name: 'Just 5 cards' }).click();
    await playRound(page);

    // When
    await openCards(page); // a fresh page load, so this reads what was saved

    // Then
    await expect(page.getByText('5 to say again, 3 new')).toBeVisible();
  });
});
