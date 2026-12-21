import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkCode } from '../../../../dev-speak/src/shared/validate.ts';
import { memoryStores } from '../../adapters/memory/stores.ts';
import { sha256 } from '../../domain/secrets.ts';
import type { OwnerStore } from '../../ports/stores.ts';
import { parseArgs } from './args.ts';
import { exportCards, importCards, invite, readCardFile, reset, users, type OwnerDeps } from './commands.ts';

const NOW = new Date('2026-12-21T09:00:00.000Z');

function deps(): OwnerDeps & { tables: ReturnType<typeof memoryStores>['tables'] } {
  const stores = memoryStores();
  const owner: OwnerStore = {
    listUsers: async () =>
      [...stores.tables.users.values()].map(({ username, profile, createdAt, lastLoginAt, lastStudyAt }) => ({
        username, displayName: profile.displayName, createdAt, lastLoginAt, lastStudyAt,
      })),
    putSharedCards: async (cards) => {
      await Promise.all(cards.map((card) => stores.cards.put({ ...card, owner: 'shared' })));
      return cards.length;
    },
  };
  return { stores, owner, clock: () => NOW, tables: stores.tables };
}

const codeIn = (line: string): string => {
  const match = /: ([A-Z0-9-]{14})$/.exec(line);
  assert.ok(match?.[1], line);
  return match[1];
};

describe('--stage', () => {
  it('is_required_with_no_default', () => {
    assert.equal(parseArgs(['invite']).ok, false);
  });

  it('must_be_dev_or_prod', () => {
    assert.equal(parseArgs(['invite', '--stage', 'staging']).ok, false);
  });

  it('is_read_with_the_words_and_other_flags', () => {
    const parsed = parseArgs(['reset', 'trung', '--stage', 'dev', '--quiet']);

    assert.deepEqual(parsed, { ok: true, value: { stage: 'dev', words: ['reset', 'trung'], flags: { stage: 'dev', quiet: true } } });
  });
});

describe('invite', () => {
  it('prints_a_code_that_passes_the_code_check_and_stores_only_its_hash', async () => {
    // Given
    const d = deps();

    // When
    const [line] = await invite(d);

    // Then
    const shown = codeIn(line ?? '');
    const check = checkCode(shown);
    assert.ok(check.ok);
    assert.equal(d.tables.invites.has(sha256(check.value)), true);
    assert.equal([...d.tables.invites.keys()].some((key) => key.includes(check.value)), false);
  });

  it('is_valid_7_days', async () => {
    const d = deps();

    await invite(d);

    const [expiresAt] = [...d.tables.invites.values()];
    assert.equal(expiresAt, Math.floor(NOW.getTime() / 1000) + 7 * 24 * 60 * 60);
  });
});

describe('reset', () => {
  const withUser = () => {
    const d = deps();
    d.tables.users.set('trung', {
      username: 'trung', passwordHash: 'scrypt$x', failedCount: 0, lockedUntil: null,
      profile: { displayName: 'Trung', goal: 'interview', lang: 'vi', newPerDay: 8, roundSize: 20, updatedAt: NOW.toISOString() },
      seq: 0, lastStudyAt: null, resetCodeHash: null, resetExpiresAt: null, deleting: false, createdAt: NOW.toISOString(), lastLoginAt: NOW.toISOString(),
    });
    return d;
  };

  it('stores_the_hash_of_the_printed_code_valid_24_hours', async () => {
    // Given
    const d = withUser();

    // When
    const [line] = await reset(d, 'trung');

    // Then
    const check = checkCode(codeIn(line ?? ''));
    assert.ok(check.ok);
    const user = d.tables.users.get('trung');
    assert.equal(user?.resetCodeHash, sha256(check.value));
    assert.equal(user?.resetExpiresAt, '2026-12-22T09:00:00.000Z');
  });

  it('says_so_for_an_unknown_user', async () => {
    assert.deepEqual(await reset(withUser(), 'nobody'), ['No user called nobody.']);
  });

  it('shows_usage_without_a_username', async () => {
    const [line] = await reset(withUser(), undefined);

    assert.match(line ?? '', /^Usage/);
  });
});

describe('users', () => {
  it('lists_usernames_with_dates_and_no_hashes', async () => {
    // Given
    const d = deps();
    d.tables.users.set('linh', {
      username: 'linh', passwordHash: 'scrypt$secret', failedCount: 0, lockedUntil: null,
      profile: { displayName: 'Linh', goal: 'interview', lang: 'vi', newPerDay: 8, roundSize: 20, updatedAt: NOW.toISOString() },
      seq: 0, lastStudyAt: null, resetCodeHash: null, resetExpiresAt: null, deleting: false, createdAt: '2026-12-01T00:00:00.000Z', lastLoginAt: '2026-12-20T00:00:00.000Z',
    });

    // When
    const lines = await users(d);

    // Then
    assert.equal(lines.length, 2);
    assert.match(lines[1] ?? '', /^linh\s+2026-12-01\s+2026-12-20\s+never$/);
    assert.equal(lines.join('\n').includes('secret'), false);
  });
});

describe('cards import', () => {
  const good = { id: 'client-1', topic: 'client', vi: 'Tình huống', en: 'Sentence', note: '', updatedAt: '2026-12-21T08:00:00.000Z' };

  it('writes_the_valid_cards_as_shared_and_counts_the_refused', async () => {
    // Given
    const d = deps();
    const file = [good, { ...good, id: 'client-2', en: '' }];

    // When
    const lines = await importCards(d, file);

    // Then
    assert.deepEqual(lines, ['Wrote 1 shared cards.', 'Refused 1 cards that broke a rule.']);
    assert.equal(d.tables.cards.get('shared\u0000client-1')?.owner, 'shared');
  });

  it('a_file_that_is_not_a_list_writes_nothing', () => {
    assert.deepEqual(readCardFile({ cards: [good] }, NOW), { cards: [], refused: 0 });
  });

  it('export_prints_the_live_shared_cards_without_the_owner_field', async () => {
    // Given
    const d = deps();
    await importCards(d, [good]);
    await d.stores.cards.remove('shared', 'client-1', NOW.toISOString());
    await importCards(d, [{ ...good, id: 'client-3' }]);

    // When
    const [json] = await exportCards(d);

    // Then
    assert.deepEqual(JSON.parse(json ?? ''), [{ ...good, id: 'client-3' }]);
  });
});
