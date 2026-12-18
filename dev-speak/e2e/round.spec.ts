import { answerQuizRight, expect, openCards, playRound, stepKind, test, type Grade } from './app';

test.describe('given a new learner on the Cards tab', () => {
  test.beforeEach(async ({ page }) => {
    await openCards(page);
  });

  test('todays_new_cards_are_offered_as_one_round', async ({ page }) => {
    await expect(page.getByText('8 cards for today')).toBeVisible();
    await expect(page.getByText('0 to say again, 8 new')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Start 8 cards/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Just 5 cards' })).toBeVisible();
  });

  test('a_new_card_is_quizzed_before_it_is_spoken', async ({ page }) => {
    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    expect(await stepKind(page)).toBe('quiz');
  });

  test('a_right_answer_is_marked_right', async ({ page }) => {
    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    await answerQuizRight(page);

    await expect(page.getByText('Right!')).toBeVisible();
    await expect(page.getByRole('button', { name: /, right answer$/ })).toBeVisible();
  });

  test('i_dont_remember_counts_as_wrong', async ({ page }) => {
    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    await page.getByRole('button', { name: "I don't remember" }).click();

    await expect(page.getByText('Not quite')).toBeVisible();
  });

  test('a_round_of_five_new_cards_quizzes_and_speaks_each_card_once', async ({ page }) => {
    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    const log = await playRound(page);

    expect(log).toMatchObject({ quizzes: 5, says: 5, isDone: true });
    await expect(page.getByLabel('0/5 Recognized')).toBeVisible();
    await expect(page.getByLabel('5 Spoken')).toBeVisible();
  });

  test('a_sentence_graded_again_is_quizzed_and_spoken_once_more', async ({ page }) => {
    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    const log = await playRound(page, { grades: ['Again'] });

    expect(log).toMatchObject({ quizzes: 6, says: 6, isDone: true });
  });

  test('a_sentence_always_graded_again_is_relearned_at_most_twice', async ({ page }) => {
    // Given
    const alwaysAgain: Grade[] = Array.from({ length: 15 }, () => 'Again');
    await page.getByRole('button', { name: 'Just 5 cards' }).click();

    // When
    const log = await playRound(page, { grades: alwaysAgain });

    // Then
    expect(log).toMatchObject({ quizzes: 15, says: 15, isDone: true });
    await expect(page.getByText('Say these again next time')).toBeVisible();
  });

  test('going_back_midway_keeps_the_graded_sentence', async ({ page }) => {
    // Given
    await page.getByRole('button', { name: 'Just 5 cards' }).click();
    await playRound(page, { saysBeforeStop: 1 });

    // When
    await page.getByRole('button', { name: 'Back', exact: true }).click();

    // Then
    await expect(page.getByText('1 to say again, 7 new')).toBeVisible();
  });

  test('a_recording_can_be_played_back_after_the_flip', async ({ page }) => {
    // Given
    await page.getByRole('button', { name: 'Just 5 cards' }).click();
    await playRound(page, { saysBeforeStop: 0 });
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: 'Stop recording' }).click();

    // When
    await page.getByRole('button', { name: 'Flip card' }).click();

    // Then
    await expect(page.getByRole('button', { name: 'Play my voice' })).toBeVisible();
  });
});

test.describe('given a quiz-only round', () => {
  test.beforeEach(async ({ page }) => {
    await openCards(page);
  });

  test('ten_questions_are_asked_and_nothing_is_spoken', async ({ page }) => {
    await page.getByRole('button', { name: /^Quiz only/ }).click();

    const log = await playRound(page);

    expect(log).toMatchObject({ quizzes: 10, listens: 5, says: 0, isDone: true });
    await expect(page.getByLabel('0/10 Recognized')).toBeVisible();
  });

  test('the_results_count_the_cards_still_waiting_to_be_spoken', async ({ page }) => {
    // Given
    await page.getByRole('button', { name: 'Just 5 cards' }).click();
    await playRound(page);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: /^Quiz only/ }).click();

    // When
    await playRound(page);

    // Then
    await expect(page.getByText('5 cards still waiting to be said out loud.')).toBeVisible();
  });

  test('the_schedule_is_unchanged_afterwards', async ({ page }) => {
    // Given
    await page.getByRole('button', { name: /^Quiz only/ }).click();
    await playRound(page);

    // When
    await page.getByRole('button', { name: 'Done', exact: true }).click();

    // Then
    await expect(page.getByText('0 to say again, 8 new')).toBeVisible();
  });
});

test.describe('given a device without an English voice', () => {
  test.use({ hasVoice: false });

  test('no_question_asks_to_listen', async ({ page }) => {
    await openCards(page);

    await page.getByRole('button', { name: /^Quiz only/ }).click();

    expect(await playRound(page)).toMatchObject({ quizzes: 10, listens: 0, isDone: true });
  });
});
