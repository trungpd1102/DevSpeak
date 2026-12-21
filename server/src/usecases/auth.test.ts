import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeHasher } from '../domain/password.ts';
import { newCode, sha256 } from '../domain/secrets.ts';
import { getProfile } from './account.ts';
import { changePassword, login, logout, logoutAll, reset, signup } from './auth.ts';
import { account, DAY, errorOf, invite, MINUTE, PASSWORD, signupBody, valueOf, world, type World } from './fixtures.ts';

const loginBody = (password = PASSWORD, username = 'trung') => ({ username, password, deviceName: 'Laptop' });

const failLogins = (deps: World, times: number) =>
  Array.from({ length: times }).reduce<Promise<unknown>>(
    async (previous) => {
      await previous;
      return login(loginBody('wrong password!'), deps);
    },
    Promise.resolve(),
  );

const isSignedIn = async (deps: World, token: string) => (await getProfile(token, deps)).ok;

describe('given an invite code', () => {
  it('signing_up_gives_a_working_session', async () => {
    // Given
    const deps = world();
    const code = await invite(deps);

    // When
    const result = await signup(signupBody(code), deps);

    // Then
    assert.equal(await isSignedIn(deps, valueOf(result).token), true);
  });

  it('the_password_is_stored_only_as_a_hash', async () => {
    // Given
    const deps = world();

    // When
    await account(deps);

    // Then
    const stored = deps.tables.users.get('trung')?.passwordHash ?? '';
    assert.match(stored, /^scrypt\$/);
    assert.equal(stored.includes(PASSWORD), false);
  });

  it('the_code_works_only_once', async () => {
    // Given
    const deps = world();
    const code = await invite(deps);
    await signup(signupBody(code, 'first'), deps);

    // When
    const second = await signup(signupBody(code, 'second'), deps);

    // Then
    assert.equal(errorOf(second), 'badInvite');
  });

  it('an_expired_code_is_refused', async () => {
    // Given
    const deps = world();
    const code = await invite(deps, 7);
    deps.advance(8 * DAY);

    // When
    const result = await signup(signupBody(code), deps);

    // Then
    assert.equal(errorOf(result), 'badInvite');
  });

  it('a_taken_username_is_refused_and_the_code_still_works', async () => {
    // Given
    const deps = world();
    await account(deps, 'trung');
    const code = await invite(deps);
    await signup(signupBody(code, 'trung'), deps);

    // When
    const retry = await signup(signupBody(code, 'trung2'), deps);

    // Then
    assert.equal(retry.ok, true);
  });

  it('a_made_up_code_is_refused', async () => {
    const result = await signup(signupBody(newCode()), world());

    assert.equal(errorOf(result), 'badInvite');
  });

  it('a_long_password_of_plain_words_is_refused', async () => {
    const deps = world();

    const result = await signup({ ...signupBody(await invite(deps)), password: 'correct horse battery' }, deps);

    assert.equal(errorOf(result), 'badPassword');
  });

  it('a_short_password_is_refused_before_anything_is_stored', async () => {
    // Given
    const deps = world();
    const code = await invite(deps);

    // When
    const result = await signup({ ...signupBody(code), password: 'short' }, deps);

    // Then
    assert.equal(errorOf(result), 'badPassword');
    assert.equal(deps.tables.invites.size, 1);
  });
});

describe('given an account', () => {
  it('the_right_password_logs_in', async () => {
    // Given
    const deps = world();
    await account(deps);

    // When
    const result = await login(loginBody(), deps);

    // Then
    assert.equal(await isSignedIn(deps, valueOf(result).token), true);
  });

  it('a_wrong_password_and_an_unknown_username_get_the_same_answer', async () => {
    // Given
    const deps = world();
    await account(deps);

    // When
    const [wrongPassword, unknownUser] = await Promise.all([
      login(loginBody('wrong password!'), deps),
      login(loginBody(PASSWORD, 'nobody'), deps),
    ]);

    // Then
    assert.equal(errorOf(wrongPassword), 'badLogin');
    assert.equal(errorOf(unknownUser), 'badLogin');
  });

  it('five_wrong_passwords_lock_it_even_against_the_right_one', async () => {
    // Given
    const deps = world();
    await account(deps);
    await failLogins(deps, 5);

    // When
    const result = await login(loginBody(), deps);

    // Then
    assert.equal(errorOf(result), 'locked');
  });

  it('four_wrong_passwords_do_not_lock_it', async () => {
    // Given
    const deps = world();
    await account(deps);
    await failLogins(deps, 4);

    // When
    const result = await login(loginBody(), deps);

    // Then
    assert.equal(result.ok, true);
  });

  it('the_lock_ends_after_15_minutes', async () => {
    // Given
    const deps = world();
    await account(deps);
    await failLogins(deps, 5);
    deps.advance(15 * MINUTE + 1);

    // When
    const result = await login(loginBody(), deps);

    // Then
    assert.equal(result.ok, true);
  });

  it('after_a_lock_ends_one_more_mistake_does_not_lock_it_again', async () => {
    // Given
    const deps = world();
    await account(deps);
    await failLogins(deps, 5);
    deps.advance(16 * MINUTE);
    await failLogins(deps, 1);

    // When
    const result = await login(loginBody(), deps);

    // Then
    assert.equal(result.ok, true);
  });

  it('a_hash_made_with_an_older_cost_is_redone_at_login', async () => {
    // Given
    const deps = world();
    await account(deps);
    const old = await makeHasher({ logN: 8, r: 8, p: 1 }).hash(PASSWORD);
    deps.tables.users.set('trung', { ...(deps.tables.users.get('trung') ?? assert.fail()), passwordHash: old });

    // When
    await login(loginBody(), deps);

    // Then
    assert.match(deps.tables.users.get('trung')?.passwordHash ?? '', /^scrypt\$10\$/);
  });
});

describe('given two signed-in devices', () => {
  const twoDevices = async () => {
    const deps = world();
    const phone = await account(deps);
    const laptop = valueOf(await login(loginBody(), deps)).token;
    return { deps, phone, laptop };
  };

  it('logging_out_ends_only_this_device', async () => {
    // Given
    const { deps, phone, laptop } = await twoDevices();

    // When
    await logout(phone, deps);

    // Then
    assert.equal(await isSignedIn(deps, phone), false);
    assert.equal(await isSignedIn(deps, laptop), true);
  });

  it('logging_out_everywhere_ends_both', async () => {
    // Given
    const { deps, phone, laptop } = await twoDevices();

    // When
    await logoutAll(phone, deps);

    // Then
    assert.equal(await isSignedIn(deps, phone), false);
    assert.equal(await isSignedIn(deps, laptop), false);
  });

  it('changing_the_password_ends_the_other_device_and_keeps_this_one', async () => {
    // Given
    const { deps, phone, laptop } = await twoDevices();

    // When
    const result = await changePassword(phone, { currentPassword: PASSWORD, newPassword: 'A-Brand-New-Secret-7', deviceName: 'Pixel' }, deps);

    // Then
    assert.equal(await isSignedIn(deps, valueOf(result).token), true);
    assert.equal(await isSignedIn(deps, laptop), false);
    assert.equal((await login(loginBody('A-Brand-New-Secret-7'), deps)).ok, true);
  });

  it('a_new_password_with_the_username_in_it_is_refused', async () => {
    // Given
    const { deps, phone } = await twoDevices();

    // When
    const result = await changePassword(phone, { currentPassword: PASSWORD, newPassword: 'Trung-Is-Here-2026!', deviceName: 'Pixel' }, deps);

    // Then
    assert.equal(errorOf(result), 'badPassword');
    assert.equal((await login(loginBody(PASSWORD), deps)).ok, true);
  });

  it('a_wrong_current_password_changes_nothing_and_counts_as_a_failure', async () => {
    // Given
    const { deps, phone, laptop } = await twoDevices();

    // When
    const result = await changePassword(phone, { currentPassword: 'not my password', newPassword: 'A-Brand-New-Secret-7', deviceName: 'Pixel' }, deps);

    // Then
    assert.equal(errorOf(result), 'badLogin');
    assert.equal(await isSignedIn(deps, laptop), true);
    assert.equal(deps.tables.users.get('trung')?.failedCount, 1);
  });
});

describe('given a session', () => {
  it('it_ends_after_180_days_unused', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    deps.advance(181 * DAY);

    // When
    const signedIn = await isSignedIn(deps, token);

    // Then
    assert.equal(signedIn, false);
  });

  it('using_it_keeps_it_alive', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    deps.advance(100 * DAY);
    await isSignedIn(deps, token);
    deps.advance(100 * DAY);

    // When
    const signedIn = await isSignedIn(deps, token);

    // Then
    assert.equal(signedIn, true);
  });

  it('a_token_with_another_username_put_in_front_is_refused', async () => {
    // Given
    const deps = world();
    const token = await account(deps, 'trung');
    await account(deps, 'victim');
    const forged = `victim${token.slice(token.indexOf('.'))}`;

    // When
    const result = await getProfile(forged, deps);

    // Then
    assert.equal(errorOf(result), 'badSession');
  });
});

describe('given a reset code from the owner', () => {
  const withResetCode = async () => {
    const deps = world();
    const phone = await account(deps);
    const code = newCode();
    await deps.users.setResetCode('trung', sha256(code), new Date(deps.clock().getTime() + DAY).toISOString());
    return { deps, phone, code };
  };

  const resetBody = (code: string) => ({ username: 'trung', code, newPassword: 'A-Brand-New-Secret-7', deviceName: 'Laptop' });

  it('it_sets_a_new_password_and_ends_other_sessions', async () => {
    // Given
    const { deps, phone, code } = await withResetCode();

    // When
    const result = await reset(resetBody(code), deps);

    // Then
    assert.equal(await isSignedIn(deps, valueOf(result).token), true);
    assert.equal(await isSignedIn(deps, phone), false);
    assert.equal((await login(loginBody('A-Brand-New-Secret-7'), deps)).ok, true);
  });

  it('it_works_only_once', async () => {
    // Given
    const { deps, code } = await withResetCode();
    await reset(resetBody(code), deps);

    // When
    const again = await reset(resetBody(code), deps);

    // Then
    assert.equal(errorOf(again), 'badCode');
  });

  it('it_stops_working_after_24_hours', async () => {
    // Given
    const { deps, code } = await withResetCode();
    deps.advance(DAY + 1);

    // When
    const result = await reset(resetBody(code), deps);

    // Then
    assert.equal(errorOf(result), 'badCode');
  });

  it('five_wrong_codes_lock_the_account', async () => {
    // Given
    const { deps } = await withResetCode();
    const wrongTries = Array.from({ length: 5 }).reduce<Promise<unknown>>(async (previous) => {
      await previous;
      return reset(resetBody(newCode()), deps);
    }, Promise.resolve());
    await wrongTries;

    // When
    const result = await login(loginBody(), deps);

    // Then
    assert.equal(errorOf(result), 'locked');
  });
});
