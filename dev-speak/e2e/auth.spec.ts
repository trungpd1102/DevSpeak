import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Page } from '@playwright/test';
import { expect, newDevice, openCards, playRound, test } from './app';

/**
 * Accounts and sync against the local server (`npm run serve` in `server/`, over DynamoDB Local).
 * Every test makes its own account, so runs never collide.
 */

const PASSWORD = 'Correct-Horse-Battery-9';
const run = promisify(execFile);

/** The owner's command, as the owner would run it. */
async function inviteCode(): Promise<string> {
  const { stdout } = await run('npm', ['run', 'invite', '--silent', '--', '--stage', 'local'], { cwd: '../server', shell: true });
  const code = /:\s+([0-9A-Z-]{14})\s*$/.exec(stdout.trim())?.[1];
  if (!code) throw new Error(`No invite code in: ${stdout}`);
  return code;
}

const newUsername = (): string => `u${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

async function signUp(page: Page, username: string): Promise<void> {
  await page.goto('/signup');
  await page.getByRole('textbox', { name: 'Invite code' }).fill(await inviteCode());
  await page.getByRole('textbox', { name: 'Username' }).fill(username);
  await page.getByRole('textbox', { name: 'Display name' }).fill('Trung');
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
  await page.getByRole('textbox', { name: 'Repeat the password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByText(`Logged in as ${username}`)).toBeVisible();
}

/** Fills the login form and, when the login is meant to work, waits until Today shows. */
async function logIn(page: Page, username: string, password = PASSWORD, isExpectedToWork = true): Promise<void> {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Username' }).fill(username);
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  if (isExpectedToWork) await expect(page.getByRole('button', { name: 'Open settings' })).toBeVisible();
}

const synced = (page: Page) => expect(page.getByText(/^Last synced/)).toBeVisible();

test.describe('given an invite code', () => {
  test('signing_up_opens_settings_with_the_profile_and_a_first_sync', async ({ page }) => {
    const username = newUsername();

    await signUp(page, username);

    await expect(page.getByRole('radio', { name: 'Standup and code review' })).toBeChecked();
    await synced(page);
  });

  test('a_used_code_is_refused', async ({ page }) => {
    // Given
    const code = await inviteCode();
    await page.goto('/signup');
    await page.getByRole('textbox', { name: 'Invite code' }).fill(code);
    await page.getByRole('textbox', { name: 'Username' }).fill(newUsername());
    await page.getByRole('textbox', { name: 'Display name' }).fill('Trung');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
    await page.getByRole('textbox', { name: 'Repeat the password' }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign up' }).click();
    await expect(page.getByText(/^Logged in as/)).toBeVisible();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();

    // When
    await page.goto('/signup');
    await page.getByRole('textbox', { name: 'Invite code' }).fill(code);
    await page.getByRole('textbox', { name: 'Username' }).fill(newUsername());
    await page.getByRole('textbox', { name: 'Display name' }).fill('Trung');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
    await page.getByRole('textbox', { name: 'Repeat the password' }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign up' }).click();

    // Then
    await expect(page.getByText('This invite code is not valid or was already used.')).toBeVisible();
  });
});

test.describe('given the sign-up form', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/signup');
    await page.getByRole('textbox', { name: 'Username' }).fill('trung');
  });

  test('a_weak_password_is_refused_with_the_missing_rules_shown', async ({ page }) => {
    // Given
    await page.getByRole('textbox', { name: 'Invite code' }).fill('ZZ10-Q0CA-NEAM');
    await page.getByRole('textbox', { name: 'Display name' }).fill('Trung');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('correct horse battery');
    await page.getByRole('textbox', { name: 'Repeat the password' }).fill('correct horse battery');

    // When
    await page.getByRole('button', { name: 'Sign up' }).click();

    // Then
    await expect(page.getByText('This password is too weak. Check the list below.')).toBeVisible();
    await expect(page.getByLabel('an uppercase letter: missing')).toBeVisible();
    await expect(page.getByLabel('a digit: missing')).toBeVisible();
    await expect(page.getByLabel('12 to 128 characters: done')).toBeVisible();
  });

  test('every_rule_is_ticked_for_a_strong_password', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);

    await expect(page.getByLabel(/: missing$/)).toHaveCount(0);
    await expect(page.getByLabel(/: done$/)).toHaveCount(8);
  });

  test('a_password_with_the_username_misses_that_rule', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('Trung-Is-Here-2026!');

    await expect(page.getByLabel('not your username: missing')).toBeVisible();
  });
});

test.describe('given progress made before the first login', () => {
  test('it_is_the_accounts_progress_on_a_second_device', async ({ page, browser }) => {
    // Given
    const username = newUsername();
    await openCards(page);
    await page.getByRole('button', { name: 'Just 5 cards' }).click();
    await playRound(page);
    await openCards(page);
    const summary = await page.getByText(/to say again/).textContent();
    await signUp(page, username);

    // When
    const other = await newDevice(browser);
    await logIn(other.page, username);
    await other.page.goto('/settings');
    await synced(other.page);
    await openCards(other.page);

    // Then
    await expect(other.page.getByText(summary ?? '')).toBeVisible();
    await other.context.close();
  });
});

test.describe('given a card made on one device', () => {
  test('it_is_listed_on_the_other_device_after_its_sync', async ({ page, browser }) => {
    // Given
    const username = newUsername();
    await signUp(page, username);
    await page.goto('/my-cards');
    await page.getByRole('textbox', { name: 'English sentence' }).fill('Let me share my screen');
    await page.getByRole('textbox', { name: 'Situation in Vietnamese' }).fill('Chia sẻ màn hình khi họp');
    await page.getByRole('button', { name: 'Save card' }).click();
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByText(/waiting to be sent/)).toBeHidden();

    // When
    const other = await newDevice(browser);
    await logIn(other.page, username);
    await other.page.goto('/settings');
    await synced(other.page);
    await other.page.goto('/my-cards');

    // Then
    await expect(other.page.getByText('Let me share my screen', { exact: true })).toBeVisible();
    await other.context.close();
  });
});

test.describe('given five wrong passwords in a row', () => {
  test('the_account_is_locked_for_a_while', async ({ page }) => {
    // Given
    const username = newUsername();
    await signUp(page, username);
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
    const wrongAttempts = Array.from({ length: 5 }, (_, index) => index);
    await wrongAttempts.reduce(async (previous) => {
      await previous;
      await logIn(page, username, 'not the password', false);
      await expect(page.getByText('Wrong username or password.')).toBeVisible();
    }, Promise.resolve());

    // When
    await logIn(page, username, PASSWORD, false);

    // Then
    await expect(page.getByText('Too many tries. Wait 15 minutes, then try again.')).toBeVisible();
  });
});

test.describe('given a logged-in device', () => {
  test('logging_out_clears_the_device_and_logging_in_brings_the_progress_back', async ({ page }) => {
    // Given
    const username = newUsername();
    await signUp(page, username);
    await openCards(page);
    await page.getByRole('button', { name: 'Just 5 cards' }).click();
    await playRound(page);
    await openCards(page);
    const summary = await page.getByText(/to say again/).textContent();
    await page.goto('/settings');
    await synced(page);

    // When
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
    await openCards(page);
    await expect(page.getByText(summary ?? '')).toBeHidden();
    await logIn(page, username);
    await page.goto('/settings');
    await synced(page);
    await openCards(page);

    // Then
    await expect(page.getByText(summary ?? '')).toBeVisible();
  });

  test('deleting_the_account_ends_the_login', async ({ page }) => {
    // Given
    const username = newUsername();
    await signUp(page, username);
    await page.getByRole('button', { name: 'Delete account' }).click();
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();

    // When
    await logIn(page, username, PASSWORD, false);

    // Then
    await expect(page.getByText('Wrong username or password.')).toBeVisible();
  });
});
