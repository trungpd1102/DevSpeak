import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readSettings } from './settings.ts';

describe('given settings saved before themes existed', () => {
  it('the_old_choices_are_kept_and_the_look_is_galaxy_following_the_phone', () => {
    // Given
    const saved = { lang: 'vi', roundSize: 10, reminderAt: '21:00' };

    // When
    const settings = readSettings(saved, 'en');

    // Then
    assert.deepEqual(settings, { lang: 'vi', roundSize: 10, reminderAt: '21:00', appearance: 'system', theme: 'galaxy' });
  });
});

describe('given a saved theme this version does not know', () => {
  it('the_theme_falls_back_to_galaxy_and_the_appearance_is_kept', () => {
    // Given
    const saved = { lang: 'en', roundSize: 20, reminderAt: null, appearance: 'dark', theme: 'neon' };

    // When
    const settings = readSettings(saved, 'en');

    // Then
    assert.deepEqual(settings, { lang: 'en', roundSize: 20, reminderAt: null, appearance: 'dark', theme: 'galaxy' });
  });
});

describe('given no saved settings', () => {
  it('the_language_comes_from_the_device', () => {
    assert.equal(readSettings(undefined, 'vi').lang, 'vi');
  });
});
