import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkCode } from '../../../dev-speak/src/shared/validate.ts';
import { formatCode, newCode, newToken, readToken, sha256 } from './secrets.ts';

describe('given a new session token', () => {
  it('it_reads_back_as_its_username_and_the_stored_hash', () => {
    // Given
    const { token, tokenHash } = newToken('trung_dev');

    // When
    const parts = readToken(token);

    // Then
    assert.deepEqual(parts, { username: 'trung_dev', tokenHash });
  });

  it('the_stored_hash_is_not_the_secret', () => {
    const { token, tokenHash } = newToken('trung_dev');

    assert.equal(token.includes(tokenHash), false);
  });
});

describe('a token that cannot be one', () => {
  const secret = 'a'.repeat(43);
  [
    ['no dot', `trung${secret}`],
    ['an upper-case username', `Trung.${secret}`],
    ['a short secret', 'trung.abc'],
    ['an empty username', `.${secret}`],
    ['not text', 42],
  ].forEach(([name, token]) => {
    it(`is_refused_with ${String(name)}`, () => {
      assert.equal(readToken(token), null);
    });
  });
});

describe('a one-time code', () => {
  it('passes_the_code_check_the_app_uses', () => {
    const code = newCode();

    assert.deepEqual(checkCode(code), { ok: true, value: code });
  });

  it('is_shown_in_groups_of_four_and_still_reads_back', () => {
    // Given
    const code = newCode();

    // When
    const shown = formatCode(code);

    // Then
    assert.match(shown, /^.{4}-.{4}-.{4}$/);
    assert.deepEqual(checkCode(shown), { ok: true, value: code });
  });

  it('a_thousand_codes_are_all_different', () => {
    const codes = new Set(Array.from({ length: 1000 }, newCode));

    assert.equal(codes.size, 1000);
  });
});

describe('a hash', () => {
  it('is_sha_256_in_base64url', () => {
    assert.equal(sha256('abc'), 'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
  });
});
