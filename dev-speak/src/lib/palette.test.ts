import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activitiesFor, contrast, resolveMode, THEME_IDS, THEMES, type ActivityColors, type ColorName, type Colors, type Mode } from './palette.ts';

const TEXT_MIN = 4.5;

/** Text colour first, background second. Every pair the spec uses for words. */
const TEXT_PAIRS: [ColorName, ColorName][] = [
  ['text', 'bg'], ['text', 'card'], ['text', 'tint'], ['text', 'goodBg'], ['text', 'badBg'],
  ['muted', 'bg'], ['muted', 'card'],
  ['primaryText', 'bg'], ['primaryText', 'card'],
  ['onPrimary', 'primary'], ['onTint', 'tint'], ['onAccent', 'accent'],
  ['good', 'goodBg'], ['good', 'card'], ['onGood', 'good'],
  ['bad', 'badBg'], ['bad', 'card'], ['onBad', 'bad'],
];

const MODES: Mode[] = ['light', 'dark'];

const COLOUR_SETS = THEME_IDS.flatMap((theme) => MODES.map((mode) => ({ name: `${theme} ${mode}`, mode, colors: THEMES[theme][mode] })));

const lowTextPairs = (colors: Colors): string[] =>
  TEXT_PAIRS.filter(([fg, bg]) => contrast(colors[fg], colors[bg]) < TEXT_MIN).map(([fg, bg]) => `${fg} on ${bg}`);

const activityPairs = (colors: Colors, id: string, activity: ActivityColors): [string, number][] => [
  [`${id} onFill on fill`, contrast(activity.onFill, activity.fill)],
  [`${id} text on bg`, contrast(activity.text, colors.bg)],
  [`${id} text on card`, contrast(activity.text, colors.card)],
];

const lowActivityPairs = (colors: Colors, mode: Mode): string[] =>
  Object.entries(activitiesFor(colors, mode))
    .flatMap(([id, activity]) => activityPairs(colors, id, activity))
    .filter(([, value]) => value < TEXT_MIN)
    .map(([label]) => label);

describe('contrast', () => {
  it('a_colour_against_itself_is_1', () => {
    assert.equal(contrast('#6A48D7', '#6A48D7'), 1);
  });

  it('black_against_white_is_21', () => {
    assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  });
});

COLOUR_SETS.forEach(({ name, mode, colors }) => {
  describe(`given the ${name} colours`, () => {
    it('every_text_pair_is_readable', () => {
      assert.deepEqual(lowTextPairs(colors), []);
    });

    it('every_activity_colour_is_readable', () => {
      assert.deepEqual(lowActivityPairs(colors, mode), []);
    });
  });
});

describe('given the appearance follows the phone', () => {
  it('a_phone_in_dark_mode_gets_dark_colours', () => {
    assert.equal(resolveMode('system', 'dark'), 'dark');
  });

  it('a_phone_that_does_not_say_gets_light_colours', () => {
    assert.equal(resolveMode('system', null), 'light');
  });
});

describe('given a fixed appearance', () => {
  it('light_stays_light_on_a_dark_phone', () => {
    assert.equal(resolveMode('light', 'dark'), 'light');
  });

  it('dark_stays_dark_on_a_light_phone', () => {
    assert.equal(resolveMode('dark', 'light'), 'dark');
  });
});
