import { type Card, type EventBatch, type Profile } from '../shared/types.ts';
import { deleteCard, getCards, getEvents, getProfile, postEvents, putCard, putProfile, type Api, type ApiError, type StoredBatch } from './api.ts';
import { settingsFromProfile } from './auth.ts';
import { isShared, mergeCards } from './cards.ts';
import { applyEvents, type LocalEvent, type LocalProgress } from './events.ts';
import { progressOf, type AppState } from './saved.ts';

/**
 * Keeping this device and the server in step. The pure parts decide what to send
 * and how a download changes progress; `runSync` runs the steps in order, through
 * `apply`, so a card graded during a sync is never lost.
 */

export type SyncState = {
  /** Number of the last event batch downloaded; 0 before the first. */
  lastSeq: number;
  /** Cards changed after this time are still to be downloaded. */
  cardsSince: string | null;
  /** Own cards changed after this time are still to be sent. */
  pushedCardsAt: string | null;
  lastSyncAt: string | null;
  /** The server no longer knows this session: studying goes on, sync waits for a new login. */
  isSessionEnded: boolean;
};

export const EMPTY_SYNC: SyncState = { lastSeq: 0, cardsSince: null, pushedCardsAt: null, lastSyncAt: null, isSessionEnded: false };

/** The server takes up to 100 events in a batch. */
export const MAX_BATCH_EVENTS = 100;
/** 50 batches a page; 200 pages is far more than a device could fall behind by. */
const MAX_PAGES = 200;
const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 10 * 60_000;

/** Waits longer after each failure in a row: 5 s, 10 s, 20 s, up to 10 minutes. */
export const retryDelayMs = (failures: number): number => Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** Math.max(0, failures - 1));

const chunk = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

/**
 * The seed goes alone, in the batch the server expects. Other events go in order, 100 a
 * batch. A batch is named after its first and last event, so a resend of the same events is
 * seen as a duplicate, while a batch that grew since gets a new name.
 */
export function outboxBatches(outbox: readonly LocalEvent[], deviceId: string): EventBatch[] {
  const seeds = outbox.filter((change) => change.type === 'seed');
  const others = outbox.filter((change) => change.type !== 'seed');
  const seedBatches = seeds.map((seed): EventBatch => ({ batchId: `seed-${deviceId}`, deviceId, events: [seed] }));
  const otherBatches = chunk(others, MAX_BATCH_EVENTS).map(
    (events): EventBatch => ({ batchId: `b-${events[0]?.id}-${events[events.length - 1]?.id}`, deviceId, events }),
  );
  return [...seedBatches, ...otherBatches];
}

export const withoutSent = (outbox: readonly LocalEvent[], sent: EventBatch): LocalEvent[] => {
  const sentIds = new Set(sent.events.map((change) => change.id));
  return outbox.filter((change) => !sentIds.has(change.id));
};

/** This device's own batches are skipped: their events were applied when they happened. */
export function applyBatches(progress: LocalProgress, batches: readonly StoredBatch[], deviceId: string): LocalProgress {
  const foreign = batches.filter((batch) => batch.deviceId !== deviceId).flatMap((batch) => batch.events);
  // A downloaded schedule has the same fields as a stored one; the server checked them.
  return applyEvents(progress, foreign as LocalEvent[]);
}

const lastSeqOf = (current: number, batches: readonly StoredBatch[]): number => batches.reduce((max, batch) => Math.max(max, batch.seq), current);

/** Own cards not yet sent: everything from before the first login, and later edits and deletions. */
export const cardsToPush = (cards: readonly Card[], pushedCardsAt: string | null): Card[] =>
  cards.filter((card) => !isShared(card) && (pushedCardsAt === null || card.updatedAt > pushedCardsAt));

const latestTime = (cards: readonly Card[], start: string | null): string | null =>
  cards.reduce<string | null>((latest, card) => (latest === null || card.updatedAt > latest ? card.updatedAt : latest), start);

/** Whichever side edited the profile later wins, as on the server. */
export const laterProfile = (local: Profile | null, remote: Profile): Profile => (local !== null && local.updatedAt > remote.updatedAt ? local : remote);

export type SyncPorts = {
  api: Api;
  token: string;
  now: () => Date;
  /** The state as it is right now, which may have moved on since the sync started. */
  read: () => AppState;
  apply: (change: (state: AppState) => AppState) => void;
};

export type SyncOutcome = { ok: true } | { ok: false; error: ApiError };

const done: SyncOutcome = { ok: true };
const failedWith = (error: ApiError): SyncOutcome => ({ ok: false, error });

type Step = (ports: SyncPorts, account: { username: string; deviceId: string }) => Promise<SyncOutcome>;

const uploadEvents: Step = (ports, { deviceId }) =>
  outboxBatches(ports.read().outbox, deviceId).reduce<Promise<SyncOutcome>>(async (previous, batch) => {
    const before = await previous;
    if (!before.ok) return before;
    const result = await postEvents(ports.api, ports.token, batch);
    if (!result.ok) return failedWith(result.error);
    ports.apply((state) => ({ ...state, outbox: withoutSent(state.outbox, batch) }));
    return done;
  }, Promise.resolve(done));

/** One page after another until the server has no more; recursion is bounded by MAX_PAGES. */
async function downloadEvents(ports: SyncPorts, deviceId: string, pagesLeft: number): Promise<SyncOutcome> {
  if (pagesLeft === 0) return done;
  const result = await getEvents(ports.api, ports.token, ports.read().sync.lastSeq);
  if (!result.ok) return failedWith(result.error);
  const { batches, hasMore } = result.value;
  ports.apply((state) => ({
    ...state,
    ...applyBatches(progressOf(state), batches, deviceId),
    sync: { ...state.sync, lastSeq: lastSeqOf(state.sync.lastSeq, batches) },
  }));
  return hasMore ? downloadEvents(ports, deviceId, pagesLeft - 1) : done;
}

const pushOneCard = (ports: SyncPorts, card: Card) =>
  card.deleted === true ? deleteCard(ports.api, ports.token, card.id) : putCard(ports.api, ports.token, card);

const ownedBy = (username: string, pushed: readonly Card[]) => (card: Card): Card =>
  pushed.some((sent) => sent.id === card.id) ? { ...card, owner: username } : card;

const pushCards: Step = async (ports, { username }) => {
  const pending = cardsToPush(ports.read().cards, ports.read().sync.pushedCardsAt);
  const outcome = await pending.reduce<Promise<SyncOutcome>>(async (previous, card) => {
    const before = await previous;
    if (!before.ok) return before;
    const result = await pushOneCard(ports, card);
    return result.ok ? done : failedWith(result.error);
  }, Promise.resolve(done));
  if (!outcome.ok) return outcome;
  ports.apply((state) => ({
    ...state,
    cards: state.cards.map(ownedBy(username, pending)),
    sync: { ...state.sync, pushedCardsAt: latestTime(pending, state.sync.pushedCardsAt) },
  }));
  return done;
};

const pullCards: Step = async (ports) => {
  const result = await getCards(ports.api, ports.token, ports.read().sync.cardsSince);
  if (!result.ok) return failedWith(result.error);
  const { cards } = result.value;
  ports.apply((state) => ({
    ...state,
    cards: mergeCards(state.cards, cards),
    sync: { ...state.sync, cardsSince: latestTime(cards, state.sync.cardsSince) },
  }));
  return done;
};

const syncProfile: Step = async (ports) => {
  const remote = await getProfile(ports.api, ports.token);
  if (!remote.ok) return failedWith(remote.error);
  const local = ports.read().profile;
  const winner = laterProfile(local, remote.value);
  if (winner !== remote.value) {
    const sent = await putProfile(ports.api, ports.token, winner);
    if (!sent.ok) return failedWith(sent.error);
  }
  ports.apply((state) => ({ ...state, profile: winner, settings: settingsFromProfile(state.settings, winner) }));
  return done;
};

const STEPS: readonly Step[] = [uploadEvents, (ports, { deviceId }) => downloadEvents(ports, deviceId, MAX_PAGES), pushCards, pullCards, syncProfile];

/** Every step in order; the first failure stops the run. A session the server has forgotten is remembered as ended. */
export async function runSync(ports: SyncPorts): Promise<SyncOutcome> {
  const { account } = ports.read();
  if (account === null) return done;
  const outcome = await STEPS.reduce<Promise<SyncOutcome>>(async (previous, step) => {
    const before = await previous;
    return before.ok ? step(ports, account) : before;
  }, Promise.resolve(done));
  if (outcome.ok) {
    ports.apply((state) => ({ ...state, sync: { ...state.sync, lastSyncAt: ports.now().toISOString() } }));
    return outcome;
  }
  if (outcome.error === 'badSession') ports.apply((state) => ({ ...state, sync: { ...state.sync, isSessionEnded: true } }));
  return outcome;
}
