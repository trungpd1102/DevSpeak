import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DECK, type CardItem } from '../src/data/cards';

declare global {
  interface Window {
    spokenTexts: string[];
  }
}

type SpeechSetup = { hasVoice: boolean };

/**
 * Replaces the browser's speech with a recorder, so tests know what the app said
 * and can choose whether the device has an English voice. Runs inside the page.
 */
function installFakeSpeech({ hasVoice }: SpeechSetup) {
  const spoken: string[] = [];
  const voice = { name: 'Test voice', lang: 'en-US', voiceURI: 'test-en-us', localService: true, default: true };
  class FakeUtterance {
    text: string;
    constructor(text?: string) {
      this.text = text ?? '';
    }
  }
  const synthesis = {
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null,
    getVoices: () => (hasVoice ? [voice] : []),
    speak: (utterance: { text: string }) => {
      spoken.push(utterance.text);
    },
    cancel: () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synthesis, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FakeUtterance, configurable: true });
  Object.defineProperty(window, 'spokenTexts', { value: spoken, configurable: true });
}

type Options = { hasVoice: boolean };

/** Every test starts with an empty browser: no saved progress, English, a phone-sized window. */
export const test = base.extend<Options>({
  hasVoice: [true, { option: true }],
  page: async ({ page, hasVoice }, use) => {
    await page.addInitScript(installFakeSpeech, { hasVoice });
    await use(page);
  },
});

export { expect };

/**
 * A second browser with nothing saved: another device. Same size, language and
 * fake speech as the first; the caller closes it.
 */
export async function newDevice(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, locale: 'en-US', permissions: ['microphone'] });
  await context.addInitScript(installFakeSpeech, { hasVoice: true });
  const page = await context.newPage();
  return { context, page };
}

export type Grade = 'Again' | 'Hard' | 'Good' | 'Easy';

export type RoundLog = { quizzes: number; listens: number; says: number; isDone: boolean };

/** `saysBeforeStop`: stop at the first speaking step after this many sentences were graded. */
type RoundPlan = { grades?: readonly Grade[]; saysBeforeStop?: number };

type StepKind = 'quiz' | 'say' | 'results';

/** More steps than any round in these tests can have: 5 cards, each said at most 3 times with a quiz before. */
const MAX_STEPS = 40;

const dontKnowButton = (page: Page) => page.getByRole('button', { name: "I don't remember" });
const flipButton = (page: Page) => page.getByRole('button', { name: 'Flip card' });
const doneButton = (page: Page) => page.getByRole('button', { name: 'Done', exact: true });
const continueButton = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
export const listenHeading = (page: Page) => page.getByText('Listen, then pick the matching situation');

export async function stepKind(page: Page): Promise<StepKind> {
  await expect(dontKnowButton(page).or(flipButton(page)).or(doneButton(page)).first()).toBeVisible();
  if (await dontKnowButton(page).isVisible()) return 'quiz';
  if (await flipButton(page).isVisible()) return 'say';
  return 'results';
}

/** Continue, and wait until the next step has replaced the feedback panel. */
export async function continueToNextStep(page: Page): Promise<void> {
  await continueButton(page).click();
  await expect(continueButton(page)).toBeHidden();
}

async function skipQuiz(page: Page): Promise<boolean> {
  const isListen = await listenHeading(page).isVisible();
  await dontKnowButton(page).click();
  await expect(page.getByText('Not quite')).toBeVisible();
  await continueToNextStep(page);
  return isListen;
}

export async function sayAndGrade(page: Page, grade: Grade): Promise<void> {
  await flipButton(page).click();
  // The grade, then its interval ("Good 10 min"): a card sentence that starts with "Good" does not match.
  const gradeButton = page.getByRole('button', { name: new RegExp(`^${grade}\\s*\\d`) });
  await gradeButton.click();
  await expect(gradeButton).toBeHidden();
}

async function playStep(page: Page, log: RoundLog, plan: RoundPlan): Promise<RoundLog> {
  if (log.isDone) return log;
  const kind = await stepKind(page);
  if (kind === 'results') return { ...log, isDone: true };
  if (kind === 'quiz') {
    const isListen = await skipQuiz(page);
    return { ...log, quizzes: log.quizzes + 1, listens: log.listens + Number(isListen) };
  }
  if (log.says >= (plan.saysBeforeStop ?? Infinity)) return log;
  await sayAndGrade(page, plan.grades?.[log.says] ?? 'Good');
  return { ...log, says: log.says + 1 };
}

/**
 * Plays the round on screen: every quiz is answered "I don't remember",
 * every sentence gets the next grade from the plan (Good when the plan runs out).
 */
export function playRound(page: Page, plan: RoundPlan = {}): Promise<RoundLog> {
  const start: RoundLog = { quizzes: 0, listens: 0, says: 0, isDone: false };
  return Array.from({ length: MAX_STEPS }).reduce<Promise<RoundLog>>(
    async (previous) => playStep(page, await previous, plan),
    Promise.resolve(start),
  );
}

const spokenTexts = (page: Page) => page.evaluate(() => [...window.spokenTexts]);

/** The card a quiz asks about: by its situation for "choose", by the sentence played for "listen". */
async function findQuizCard(page: Page): Promise<CardItem | undefined> {
  const text = await page.locator('body').innerText();
  if (!(await listenHeading(page).isVisible())) {
    return DECK.find((card) => text.includes(card.vi) && text.includes(card.en));
  }
  const played = (await spokenTexts(page)).at(-1);
  return DECK.find((card) => card.en === played && text.includes(card.vi));
}

export async function answerQuizRight(page: Page): Promise<CardItem> {
  await expect.poll(() => findQuizCard(page)).toBeDefined();
  const card = await findQuizCard(page);
  if (!card) throw new Error('The quiz card was found a moment ago and is gone');
  const isListen = await listenHeading(page).isVisible();
  await page.getByRole('button', { name: isListen ? card.vi : card.en, exact: true }).click();
  return card;
}

export async function openCards(page: Page): Promise<void> {
  await page.goto('/cards');
  await expect(page.getByRole('button', { name: /^Quiz only/ })).toBeVisible();
}
