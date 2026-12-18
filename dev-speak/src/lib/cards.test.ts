import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Card } from '../shared/types.ts';
import { deckOf, LOCAL_OWNER, makeOwnCard, mergeCards, ownCards, tombstone } from './cards.ts';

const MORNING = '2026-12-18T08:00:00.000Z';
const NOON = '2026-12-18T12:00:00.000Z';
const EVENING = '2026-12-18T20:00:00.000Z';

const shared = (id: string, en: string, updatedAt = MORNING): Card => ({
  id, topic: 'client', vi: 'Tình huống', en, note: '', owner: 'shared', updatedAt,
});

const own = (id: string, en: string, updatedAt = MORNING, owner = LOCAL_OWNER): Card => ({
  id, topic: 'mine', vi: 'Tình huống', en, note: '', owner, updatedAt,
});

const sentences = (cards: readonly Card[]): string[] => cards.map((card) => card.en);

describe('given a card edited on two devices', () => {
  it('the_later_edit_wins_when_it_is_downloaded', () => {
    const merged = mergeCards([own('mine-a', 'Phone edit', MORNING)], [own('mine-a', 'PC edit', EVENING)]);

    assert.deepEqual(sentences(merged), ['PC edit']);
  });

  it('the_later_edit_wins_when_it_is_the_local_one', () => {
    const merged = mergeCards([own('mine-a', 'Phone edit', EVENING)], [own('mine-a', 'PC edit', MORNING)]);

    assert.deepEqual(sentences(merged), ['Phone edit']);
  });

  it('at_the_same_moment_the_download_wins', () => {
    const merged = mergeCards([own('mine-a', 'Phone edit', NOON)], [own('mine-a', 'Server copy', NOON)]);

    assert.deepEqual(sentences(merged), ['Server copy']);
  });
});

describe('given a deleted card', () => {
  it('the_tombstone_removes_it_from_the_deck', () => {
    // Given
    const card = own('mine-a', 'Ship it');
    const stored = mergeCards([card], [tombstone(card, NOON)]);

    // When
    const deck = deckOf([], stored);

    // Then
    assert.deepEqual(deck, []);
  });

  it('an_older_edit_arriving_after_the_deletion_does_not_bring_it_back', () => {
    // Given
    const deleted = tombstone(own('mine-a', 'Ship it'), EVENING);
    const stored = mergeCards([deleted], [own('mine-a', 'Ship it today', NOON)]);

    // When
    const deck = deckOf([], stored);

    // Then
    assert.deepEqual(deck, []);
  });

  it('a_deleted_shared_card_leaves_the_built_in_set', () => {
    const deck = deckOf([shared('client-1', 'Hello'), shared('client-2', 'Bye')], [tombstone(shared('client-1', 'Hello'), NOON)]);

    assert.deepEqual(sentences(deck), ['Bye']);
  });
});

describe('given a shared card and an own card with the same id', () => {
  it('both_stay_in_the_deck', () => {
    const deck = deckOf([shared('same-id', 'Shared sentence')], [own('same-id', 'My sentence')]);

    assert.deepEqual(sentences(deck).toSorted(), ['My sentence', 'Shared sentence']);
  });
});

describe('given an own card made before login and its copy from the account', () => {
  it('they_are_one_card', () => {
    const merged = mergeCards([own('mine-a', 'Ship it', MORNING)], [own('mine-a', 'Ship it', MORNING, 'trung')]);

    assert.equal(merged.length, 1);
  });
});

describe('given built-in cards and own cards', () => {
  it('own_cards_come_first_in_the_deck', () => {
    const deck = deckOf([shared('client-1', 'Shared')], [own('mine-a', 'Mine')]);

    assert.deepEqual(sentences(deck), ['Mine', 'Shared']);
  });

  it('a_paused_card_is_left_out_and_a_resumed_one_is_back', () => {
    // Given
    const paused = { 'client-1': { isPaused: true, at: NOON }, 'client-2': { isPaused: false, at: NOON } };

    // When
    const deck = deckOf([shared('client-1', 'Paused'), shared('client-2', 'Resumed')], [], paused);

    // Then
    assert.deepEqual(sentences(deck), ['Resumed']);
  });

  it('a_newer_shared_card_from_the_server_replaces_the_built_in_copy', () => {
    const deck = deckOf([shared('client-1', 'Old wording', MORNING)], [shared('client-1', 'New wording', EVENING)]);

    assert.deepEqual(sentences(deck), ['New wording']);
  });

  it('the_list_of_own_cards_leaves_out_shared_and_deleted_ones', () => {
    // Given
    const kept = makeOwnCard({ vi: 'Tình huống', en: 'Kept', note: '' }, 'a1', MORNING);
    const removed = tombstone(makeOwnCard({ vi: 'Tình huống', en: 'Removed', note: '' }, 'b2', MORNING), NOON);

    // When
    const cards = ownCards([shared('client-1', 'Shared'), kept, removed]);

    // Then
    assert.deepEqual(sentences(cards), ['Kept']);
  });
});
