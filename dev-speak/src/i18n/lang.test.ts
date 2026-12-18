import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DICTS, startLang } from './lang.ts';

describe('startLang', () => {
  it('a_vietnamese_phone_starts_in_vietnamese', () => {
    assert.equal(startLang(['vi-VN', 'en-US']), 'vi');
  });

  it('an_english_phone_starts_in_english', () => {
    assert.equal(startLang(['en-US', 'vi-VN']), 'en');
  });

  it('any_other_language_starts_in_english', () => {
    assert.equal(startLang(['ja-JP']), 'en');
  });

  it('a_phone_with_no_language_starts_in_english', () => {
    assert.equal(startLang([]), 'en');
  });
});

describe('dictionaries', () => {
  it('english_counts_one_and_many_differently', () => {
    assert.deepEqual([DICTS.en.myCards.saved(1), DICTS.en.myCards.saved(2)], ['1 card saved', '2 cards saved']);
  });

  it('both_languages_have_seven_weekdays', () => {
    assert.deepEqual([DICTS.vi.today.weekdays.length, DICTS.en.today.weekdays.length], [7, 7]);
  });
});
