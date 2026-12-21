import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkBatch, checkCard, checkCode, checkEvent, checkName, checkPassword, checkProfile, checkReminder, checkUsername, passwordProblems, type PasswordRule } from './validate.ts';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const minutesFromNow = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();

const errorOf = <T>(check: { ok: true; value: T } | { ok: false; error: string }) => (check.ok ? null : check.error);

describe('username', () => {
  it('is_lower_cased_and_trimmed', () => {
    assert.deepEqual(checkUsername('  Trung_Dev '), { ok: true, value: 'trung_dev' });
  });

  ['ab', 'a'.repeat(31), 'trung.dev', 'trung dev', 'tr€ng', 42].forEach((input) => {
    it(`is_refused_outside_3_to_30_letters_digits_or_underscores (${String(input)})`, () => {
      assert.equal(errorOf(checkUsername(input)), 'badUsername');
    });
  });

  it('shared_is_reserved_for_the_built_in_cards', () => {
    assert.equal(errorOf(checkUsername('Shared')), 'badUsername');
  });
});

describe('given a new password', () => {
  const STRONG = 'Correct-Horse-Battery-9';

  it('a_long_mixed_password_is_accepted', () => {
    assert.deepEqual(checkPassword(STRONG, 'trung'), { ok: true, value: STRONG });
  });

  it('vietnamese_letters_count_as_lower_and_upper_case_letters', () => {
    assert.deepEqual(passwordProblems('Mật-Khẩu-Của-Tôi-9', 'trung'), []);
  });

  it('typed_composed_or_decomposed_is_the_same_password', () => {
    // Given
    const composed = 'Mật khẩu của tôi #9';
    const decomposed = composed.normalize('NFD');

    // When
    const [fromPhone, fromPc] = [checkPassword(composed, 'trung'), checkPassword(decomposed, 'trung')];

    // Then
    assert.deepEqual(fromPhone, fromPc);
  });

  it('something_that_is_not_text_is_refused', () => {
    assert.equal(errorOf(checkPassword(null, 'trung')), 'badPassword');
  });

  const broken: [string, string, PasswordRule][] = [
    ['eleven char', 'Abcxyz-9Qrt'.slice(0, 11), 'length'],
    ['129 characters', `Aa1-${'xyzw'.repeat(32)}`.slice(0, 129), 'length'],
    ['no lowercase letter', 'CORRECT-HORSE-9', 'lower'],
    ['no uppercase letter', 'correct-horse-9', 'upper'],
    ['no digit', 'Correct-Horse-Battery', 'digit'],
    ['no symbol', 'CorrectHorse9Battery', 'symbol'],
    ['the username inside', 'My-Name-Is-Trung-9', 'username'],
    ['a common word with look-alikes', 'P@ssw0rd-2026!', 'common'],
    ['a keyboard row', 'Qwerty-9-Qwerty!', 'common'],
    ['four of one character', 'Corrrrect-Horse-9', 'pattern'],
    ['a counting run', 'Horse-Battery-1234', 'pattern'],
    ['a backwards run', 'Horse-Battery-Dcba-9', 'pattern'],
  ];
  broken.forEach(([name, password, rule]) => {
    it(`${name.replaceAll(' ', '_')}_breaks_the_${rule}_rule`, () => {
      assert.equal(passwordProblems(password, 'trung').includes(rule), true);
      assert.equal(errorOf(checkPassword(password, 'trung')), 'badPassword');
    });
  });

  it('a_common_word_inside_a_longer_password_is_fine', () => {
    assert.deepEqual(passwordProblems('Passage-Of-Time-9', 'trung'), []);
  });

  it('an_empty_password_breaks_every_rule_but_username_and_pattern', () => {
    assert.deepEqual(passwordProblems('', 'trung'), ['length', 'lower', 'upper', 'digit', 'symbol', 'common']);
  });
});

describe('given a profile', () => {
  const profile = { displayName: '  Trung ', goal: 'interview', lang: 'vi', newPerDay: 8, roundSize: 20, updatedAt: minutesFromNow(-1) };

  it('a_valid_one_is_kept_with_the_name_trimmed', () => {
    assert.deepEqual(checkProfile(profile, NOW), { ok: true, value: { ...profile, displayName: 'Trung' } });
  });

  const broken: [string, Record<string, unknown>][] = [
    ['an empty name', { displayName: '   ' }],
    ['a name over 40 characters', { displayName: 'a'.repeat(41) }],
    ['a name with a control character', { displayName: 'Trung\u0007' }],
    ['an unknown goal', { goal: 'fun' }],
    ['an unknown language', { lang: 'fr' }],
    ['more than 20 new cards a day', { newPerDay: 21 }],
    ['part of a new card', { newPerDay: 2.5 }],
    ['a round of 15', { roundSize: 15 }],
    ['a time 10 minutes ahead', { updatedAt: minutesFromNow(10) }],
    ['a time that is not UTC', { updatedAt: '2026-12-18T19:00:00+07:00' }],
    ['a time without milliseconds', { updatedAt: '2026-12-18T11:59:00Z' }],
  ];
  broken.forEach(([name, change]) => {
    it(`is_refused_with ${name}`, () => {
      assert.equal(errorOf(checkProfile({ ...profile, ...change }, NOW)), 'badProfile');
    });
  });

  it('a_clock_4_minutes_fast_is_accepted', () => {
    assert.equal(checkProfile({ ...profile, updatedAt: minutesFromNow(4) }, NOW).ok, true);
  });
});

describe('given a card', () => {
  const card = { id: 'mine-abc123', topic: 'mine', vi: 'Xin review PR', en: 'Could you review my PR?', note: '', updatedAt: minutesFromNow(-1) };

  it('the_owner_comes_from_the_caller_not_the_input', () => {
    const check = checkCard({ ...card, owner: 'shared' }, 'trung', NOW);

    assert.equal(check.ok && check.value.owner, 'trung');
  });

  it('an_own_card_must_have_a_mine_id', () => {
    assert.equal(errorOf(checkCard({ ...card, id: 'client-1' }, 'trung', NOW)), 'badCard');
  });

  it('a_shared_card_keeps_its_short_built_in_id', () => {
    assert.equal(checkCard({ ...card, id: 'daily-1', topic: 'daily' }, 'shared', NOW).ok, true);
  });

  const broken: [string, Record<string, unknown>][] = [
    ['an empty sentence', { en: '' }],
    ['a sentence over 300 characters', { en: 'a'.repeat(301) }],
    ['a situation over 300 characters', { vi: 'á'.repeat(301) }],
    ['a note over 500 characters', { note: 'a'.repeat(501) }],
    ['an unknown topic', { topic: 'gaming' }],
    ['an id with a slash', { id: 'mine-a/b' }],
    ['no update time', { updatedAt: undefined }],
  ];
  broken.forEach(([name, change]) => {
    it(`is_refused_with ${name}`, () => {
      assert.equal(errorOf(checkCard({ ...card, ...change }, 'trung', NOW)), 'badCard');
    });
  });
});

const schedule = {
  due: '2026-12-19T12:00:00.000Z',
  stability: 3.2,
  difficulty: 5.1,
  elapsed_days: 0,
  scheduled_days: 1,
  learning_steps: 0,
  reps: 1,
  lapses: 0,
  state: 2,
  last_review: '2026-12-18T11:59:00.000Z',
};

const gradeEvent = (overrides: Record<string, unknown> = {}) => ({
  id: 'event-0001',
  type: 'grade',
  version: 1,
  at: minutesFromNow(-1),
  payload: { cardId: 'client-1', card: schedule, date: '2026-12-18', isNew: false },
  ...overrides,
});

const seedEvent = {
  id: 'event-seed',
  type: 'seed',
  version: 1,
  at: minutesFromNow(-1),
  payload: { srs: { 'client-1': schedule }, days: {}, paused: {} },
};

describe('given an event', () => {
  it('a_valid_grade_is_accepted', () => {
    assert.equal(checkEvent(gradeEvent(), NOW).ok, true);
  });

  const broken: [string, Record<string, unknown>][] = [
    ['an unknown type', { type: 'removeCard' }],
    ['a newer version than this code knows', { version: 2 }],
    ['a time 10 minutes ahead', { at: minutesFromNow(10) }],
    ['a short id', { id: 'e1' }],
    ['a schedule in an unknown state', { payload: { cardId: 'client-1', card: { ...schedule, state: 4 }, date: '2026-12-18', isNew: false } }],
    ['a date that is not a day', { payload: { cardId: 'client-1', card: schedule, date: '18/12/2026', isNew: false } }],
    ['card counts sent as practice', { type: 'practice', payload: { date: '2026-12-18', field: 'cards', amount: 1 } }],
    ['negative practice', { type: 'practice', payload: { date: '2026-12-18', field: 'quiz', amount: -1 } }],
    ['more than a day of speaking', { type: 'practice', payload: { date: '2026-12-18', field: 'speakSec', amount: 86_401 } }],
    ['a pause without a yes or no', { type: 'pauseCard', payload: { cardId: 'client-1' } }],
    ['a seed with a broken schedule', { ...seedEvent, payload: { srs: { 'client-1': { due: 'soon' } }, days: {}, paused: {} } }],
  ];
  broken.forEach(([name, change]) => {
    it(`is_refused_with ${name}`, () => {
      assert.equal(errorOf(checkEvent(gradeEvent(change), NOW)), 'badEvent');
    });
  });
});

describe('given a batch of events', () => {
  const batch = { batchId: 'batch-0001', deviceId: 'device-01', events: [gradeEvent()] };

  it('a_valid_one_is_accepted', () => {
    assert.equal(checkBatch(batch, NOW).ok, true);
  });

  it('an_empty_one_is_refused', () => {
    assert.equal(errorOf(checkBatch({ ...batch, events: [] }, NOW)), 'badBatch');
  });

  it('more_than_100_events_are_refused', () => {
    assert.equal(errorOf(checkBatch({ ...batch, events: Array.from({ length: 101 }, () => gradeEvent()) }, NOW)), 'badBatch');
  });

  it('one_bad_event_refuses_the_whole_batch', () => {
    assert.equal(errorOf(checkBatch({ ...batch, events: [gradeEvent(), gradeEvent({ type: 'removeCard' })] }, NOW)), 'badEvent');
  });

  it('a_seed_alone_in_its_seed_batch_is_accepted', () => {
    assert.equal(checkBatch({ batchId: 'seed-device-01', deviceId: 'device-01', events: [seedEvent] }, NOW).ok, true);
  });

  const seedRuleBreaks: [string, Record<string, unknown>][] = [
    ['a seed in an ordinary batch', { events: [seedEvent] }],
    ['a seed with other events', { batchId: 'seed-device-01', events: [seedEvent, gradeEvent()] }],
    ['a seed batch without a seed', { batchId: 'seed-device-01', events: [gradeEvent()] }],
    ["another device's seed batch", { batchId: 'seed-device-02', events: [seedEvent] }],
  ];
  seedRuleBreaks.forEach(([name, change]) => {
    it(`is_refused_with ${name}`, () => {
      assert.equal(errorOf(checkBatch({ ...batch, ...change }, NOW)), 'badBatch');
    });
  });
});

describe('display or device name', () => {
  it('is_trimmed', () => {
    assert.deepEqual(checkName('  Pixel 8 '), { ok: true, value: 'Pixel 8' });
  });

  ['', '   ', 'a'.repeat(41), 'tab\tinside', 7].forEach((input) => {
    it(`is_refused_when_empty_too_long_or_with_control_characters (${JSON.stringify(input)})`, () => {
      assert.equal(errorOf(checkName(input)), 'badName');
    });
  });
});

describe('invite or reset code', () => {
  it('is_read_without_spaces_or_dashes_in_capitals', () => {
    assert.deepEqual(checkCode(' abcd-efgh-jkmn '), { ok: true, value: 'ABCDEFGHJKMN' });
  });

  it('letters_that_look_like_digits_are_read_as_digits', () => {
    assert.deepEqual(checkCode('OIL0-1234-5678'), { ok: true, value: '011012345678' });
  });

  ['ABCDEFGHJKM', 'ABCDEFGHJKMNP', 'ABCDEFGHJKMU', 42].forEach((input) => {
    it(`is_refused_unless_12_letters_of_the_alphabet (${String(input)})`, () => {
      assert.equal(errorOf(checkCode(input)), 'badCode');
    });
  });
});

describe('given a reminder', () => {
  const reminder = {
    deviceId: 'device-01',
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
    p256dh: 'B'.repeat(87),
    auth: 'a'.repeat(22),
    remindAt: '21:00',
    utcOffsetMinutes: 420,
    lang: 'vi',
  };

  ['https://fcm.googleapis.com/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/x', 'https://wns2-sg2p.notify.windows.com/x'].forEach(
    (endpoint) => {
      it(`a_push_service_address_is_accepted (${new URL(endpoint).hostname})`, () => {
        assert.equal(checkReminder({ ...reminder, endpoint }).ok, true);
      });
    },
  );

  const broken: [string, Record<string, unknown>][] = [
    ['another host', { endpoint: 'https://example.com/push' }],
    ['a host that only contains a push host', { endpoint: 'https://fcm.googleapis.com.evil.example/x' }],
    ['a host that only ends like one', { endpoint: 'https://evilpush.apple.com.example/x' }],
    ['plain http', { endpoint: 'http://fcm.googleapis.com/x' }],
    ['another port', { endpoint: 'https://fcm.googleapis.com:8443/x' }],
    ['a user name in the address', { endpoint: 'https://me@fcm.googleapis.com/x' }],
    ['a key of the wrong length', { p256dh: 'B'.repeat(86) }],
    ['a secret of the wrong length', { auth: 'a'.repeat(23) }],
    ['24:00', { remindAt: '24:00' }],
    ['an offset past 14 hours', { utcOffsetMinutes: 841 }],
    ['an unknown language', { lang: 'de' }],
  ];
  broken.forEach(([name, change]) => {
    it(`is_refused_with ${name}`, () => {
      assert.equal(errorOf(checkReminder({ ...reminder, ...change })), 'badReminder');
    });
  });
});
