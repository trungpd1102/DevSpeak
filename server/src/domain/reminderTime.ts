const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * The next moment, in UTC, when the learner's clock shows `remindAt` (`HH:MM`).
 * `utcOffsetMinutes` is the learner's offset: 420 for Hanoi.
 */
export function nextReminderAt(remindAt: string, utcOffsetMinutes: number, now: Date): Date {
  const [hours = 0, minutes = 0] = remindAt.split(':').map(Number);
  const offsetMs = utcOffsetMinutes * MINUTE_MS;
  const local = new Date(now.getTime() + offsetMs);
  const todayAt = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hours, minutes) - offsetMs;
  return new Date(todayAt > now.getTime() ? todayAt : todayAt + DAY_MS);
}
