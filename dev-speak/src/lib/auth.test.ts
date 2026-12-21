import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deviceNameOf, loginErrors, profileWithSettings, settingsFromProfile, signupErrors } from './auth.ts';
import { defaultSettings } from './settings.ts';

const GOOD_SIGNUP = { inviteCode: '9TAW-7NM2-YD01', username: 'trung', displayName: 'Trung', password: 'correct horse battery', repeat: 'correct horse battery' };

describe('given a sign-up form', () => {
  it('a_complete_form_has_no_errors', () => {
    assert.deepEqual(signupErrors(GOOD_SIGNUP), {});
  });

  it('a_repeat_that_differs_is_a_mismatch', () => {
    assert.deepEqual(signupErrors({ ...GOOD_SIGNUP, repeat: 'correct horse batter' }), { repeat: 'mismatch' });
  });

  it('a_short_password_and_a_bad_username_are_both_reported', () => {
    const errors = signupErrors({ ...GOOD_SIGNUP, username: 'Trung Pham', password: 'short', repeat: 'short' });

    assert.deepEqual(errors, { username: 'badUsername', password: 'badPassword' });
  });
});

describe('given a login form', () => {
  it('an_empty_password_is_reported_without_judging_its_strength', () => {
    assert.deepEqual(loginErrors({ username: 'trung', password: '' }), { password: 'badPassword' });
  });

  it('surrounding_spaces_in_the_username_are_ignored', () => {
    assert.deepEqual(loginErrors({ username: ' trung ', password: 'x' }), {});
  });
});

describe('given a platform name', () => {
  it('each_known_platform_gets_a_readable_device_name_and_others_a_plain_one', () => {
    assert.equal(deviceNameOf('android'), 'Android phone');
    assert.equal(deviceNameOf('windows'), 'Device');
  });
});

describe('given a downloaded profile', () => {
  it('its_language_and_round_size_replace_the_device_ones_and_the_look_stays', () => {
    // Given
    const settings = { ...defaultSettings('en'), theme: 'ocean' as const };
    const profile = { displayName: 'Trung', goal: 'interview' as const, lang: 'vi' as const, newPerDay: 8, roundSize: 5 as const, updatedAt: '2026-12-18T12:00:00.000Z' };

    // When
    const next = settingsFromProfile(settings, profile);

    // Then
    assert.deepEqual(next, { ...settings, lang: 'vi', roundSize: 5 });
  });

  it('a_settings_change_moves_into_the_profile_with_a_new_time', () => {
    const profile = { displayName: 'Trung', goal: 'interview' as const, lang: 'vi' as const, newPerDay: 8, roundSize: 5 as const, updatedAt: '2026-12-18T12:00:00.000Z' };

    const next = profileWithSettings(profile, { roundSize: 20 }, '2026-12-19T12:00:00.000Z');

    assert.deepEqual(next, { ...profile, roundSize: 20, updatedAt: '2026-12-19T12:00:00.000Z' });
  });
});
