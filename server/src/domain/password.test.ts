import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeHasher, parseStoredHash } from './password.ts';

/** A full-strength hash takes about half a second; tests use a lower cost and one full-strength check. */
const hasher = makeHasher({ logN: 10, r: 8, p: 1 });

describe('given a stored password', () => {
  it('the_same_password_matches', async () => {
    // Given
    const stored = await hasher.hash('correct horse battery');

    // When
    const check = await hasher.verify('correct horse battery', stored);

    // Then
    assert.deepEqual(check, { isMatch: true, needsRehash: false });
  });

  it('a_wrong_password_does_not_match', async () => {
    // Given
    const stored = await hasher.hash('correct horse battery');

    // When
    const check = await hasher.verify('correct horse batterY', stored);

    // Then
    assert.equal(check.isMatch, false);
  });

  it('typed_on_another_keyboard_as_decomposed_letters_it_still_matches', async () => {
    // Given
    const stored = await hasher.hash('mật khẩu của tôi');

    // When
    const check = await hasher.verify('mật khẩu của tôi'.normalize('NFD'), stored);

    // Then
    assert.equal(check.isMatch, true);
  });

  it('two_hashes_of_one_password_differ_because_of_the_salt', async () => {
    const [first, second] = await Promise.all([hasher.hash('same password'), hasher.hash('same password')]);

    assert.notEqual(first, second);
  });
});

describe('the stored format', () => {
  it('names_its_cost_so_it_can_be_raised_later', async () => {
    const stored = await hasher.hash('correct horse battery');

    assert.match(stored, /^scrypt\$10\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
  });

  it('parses_back_into_its_cost_salt_and_key', async () => {
    // Given
    const stored = await hasher.hash('correct horse battery');

    // When
    const parsed = parseStoredHash(stored);

    // Then
    assert.deepEqual(parsed?.cost, { logN: 10, r: 8, p: 1 });
    assert.equal(parsed?.salt.length, 16);
    assert.equal(parsed?.key.length, 32);
  });

  it('a_full_strength_hash_uses_n_2_to_the_17', async () => {
    const stored = await makeHasher().hash('correct horse battery');

    assert.match(stored, /^scrypt\$17\$8\$1\$/);
  });
});

describe('given a hash made with an older, lower cost', () => {
  it('a_match_is_reported_as_needing_a_new_hash', async () => {
    // Given
    const stored = await makeHasher({ logN: 8, r: 8, p: 1 }).hash('correct horse battery');

    // When
    const check = await hasher.verify('correct horse battery', stored);

    // Then
    assert.deepEqual(check, { isMatch: true, needsRehash: true });
  });
});

describe('given no stored password', () => {
  it('nothing_matches_an_unknown_user', async () => {
    const check = await hasher.verify('any password at all', null);

    assert.equal(check.isMatch, false);
  });

  it('nothing_matches_a_damaged_hash', async () => {
    const check = await hasher.verify('any password at all', 'scrypt$10$8$1$broken');

    assert.equal(check.isMatch, false);
  });
});
