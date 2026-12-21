import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Card } from '../../../dev-speak/src/shared/types.ts';
import { deleteCard, getCards, MAX_OWN_CARDS, putCard } from './cards.ts';
import { account, errorOf, MINUTE, valueOf, world, type World } from './fixtures.ts';

const cardBody = (deps: World, id: string, en: string, minutesAgo = 0) => ({
  id,
  topic: 'mine',
  vi: 'Tình huống',
  en,
  note: '',
  updatedAt: new Date(deps.clock().getTime() - minutesAgo * MINUTE).toISOString(),
});

const sharedCard = (deps: World, id: string, en: string): Card => ({
  id, topic: 'client', vi: 'Tình huống', en, note: '', owner: 'shared', updatedAt: deps.clock().toISOString(),
});

const sentences = (cards: readonly Card[]): string[] => cards.map((card) => card.en).toSorted();

describe('given shared cards and cards of two people', () => {
  it('each_person_downloads_the_shared_set_and_only_their_own', async () => {
    // Given
    const deps = world();
    await deps.cards.put(sharedCard(deps, 'client-1', 'Shared sentence'));
    const trung = await account(deps, 'trung');
    const linh = await account(deps, 'linh');
    await putCard(trung, 'mine-t1', cardBody(deps, 'mine-t1', 'Trung sentence'), deps);
    await putCard(linh, 'mine-l1', cardBody(deps, 'mine-l1', 'Linh sentence'), deps);

    // When
    const result = await getCards(trung, null, deps);

    // Then
    assert.deepEqual(sentences(valueOf(result).cards), ['Shared sentence', 'Trung sentence']);
  });
});

describe('given a signed-in person', () => {
  it('a_card_is_stored_as_theirs_whatever_owner_the_body_names', async () => {
    // Given
    const deps = world();
    const token = await account(deps, 'trung');

    // When
    const stored = await putCard(token, 'mine-a1', { ...cardBody(deps, 'mine-a1', 'Mine'), owner: 'linh' }, deps);

    // Then
    assert.equal(valueOf(stored).owner, 'trung');
  });

  it('a_shared_card_id_cannot_be_written', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const result = await putCard(token, 'client-1', { ...cardBody(deps, 'client-1', 'Overwrite'), topic: 'client' }, deps);

    // Then
    assert.equal(errorOf(result), 'badCard');
    assert.equal(deps.tables.cards.size, 0);
  });

  it('the_id_in_the_address_must_match_the_card', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const result = await putCard(token, 'mine-other', cardBody(deps, 'mine-a1', 'Mine'), deps);

    // Then
    assert.equal(errorOf(result), 'badCard');
  });

  it('an_older_edit_does_not_replace_a_newer_one', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await putCard(token, 'mine-a1', cardBody(deps, 'mine-a1', 'Newer', 1), deps);

    // When
    const stored = await putCard(token, 'mine-a1', cardBody(deps, 'mine-a1', 'Older', 5), deps);

    // Then
    assert.equal(valueOf(stored).en, 'Newer');
  });

  it('a_deleted_card_comes_down_as_a_tombstone_to_other_devices', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await putCard(token, 'mine-a1', cardBody(deps, 'mine-a1', 'Gone soon'), deps);
    const lastDownload = deps.clock().toISOString();
    deps.advance(MINUTE);
    await deleteCard(token, 'mine-a1', deps);

    // When
    const result = await getCards(token, lastDownload, deps);

    // Then
    assert.deepEqual(valueOf(result).cards.map((card) => [card.id, card.deleted]), [['mine-a1', true]]);
  });

  it('only_cards_changed_since_the_last_download_come_down', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await putCard(token, 'mine-old', cardBody(deps, 'mine-old', 'Old'), deps);
    const lastDownload = deps.clock().toISOString();
    deps.advance(MINUTE);
    await putCard(token, 'mine-new', cardBody(deps, 'mine-new', 'New'), deps);

    // When
    const result = await getCards(token, lastDownload, deps);

    // Then
    assert.deepEqual(sentences(valueOf(result).cards), ['New']);
  });

  it('deleting_a_card_that_is_not_there_succeeds_so_a_resend_works', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const result = await deleteCard(token, 'mine-never', deps);

    // Then
    assert.equal(result.ok, true);
    assert.equal(deps.tables.cards.size, 0);
  });
});

describe('given someone with the most cards allowed', () => {
  const fullAccount = async () => {
    const deps = world();
    const token = await account(deps);
    const at = deps.clock().toISOString();
    Array.from({ length: MAX_OWN_CARDS }, (_, index) => `mine-${String(index).padStart(4, '0')}`).forEach((id) => {
      deps.tables.cards.set(`trung\u0000${id}`, { id, topic: 'mine', vi: 'v', en: 'e', note: '', owner: 'trung', updatedAt: at });
    });
    return { deps, token };
  };

  it('a_new_card_is_refused', async () => {
    // Given
    const { deps, token } = await fullAccount();

    // When
    const result = await putCard(token, 'mine-extra', cardBody(deps, 'mine-extra', 'One too many'), deps);

    // Then
    assert.equal(errorOf(result), 'tooManyCards');
  });

  it('editing_an_existing_card_still_works', async () => {
    // Given
    const { deps, token } = await fullAccount();
    deps.advance(MINUTE);

    // When
    const result = await putCard(token, 'mine-0001', cardBody(deps, 'mine-0001', 'Edited'), deps);

    // Then
    assert.equal(valueOf(result).en, 'Edited');
  });
});

describe('without a session', () => {
  it('no_cards_are_given_out', async () => {
    const result = await getCards('trung.' + 'a'.repeat(43), null, world());

    assert.equal(errorOf(result), 'badSession');
  });
});
