const MINUTE_MS = 60_000;
const MINUTES_PER_DAY = 60 * 24;

/** Local calendar day, so a session at 23:30 in Hanoi counts for that evening. */
export function dateKey(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Midnight, `days` away from the calendar day of `date`. */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Monday to Sunday of the week containing `date`. */
export function weekOf(date: Date): Date[] {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => addDays(date, index - daysSinceMonday));
}

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export type IntervalUnit = 'minute' | 'hour' | 'day' | 'month';

/** Time until the next review, rounded to one unit. The words come from the chosen language. */
export function intervalBetween(from: Date, to: Date): { value: number; unit: IntervalUnit } {
  const minutes = Math.max(1, Math.round((to.getTime() - from.getTime()) / MINUTE_MS));
  if (minutes < 60) return { value: minutes, unit: 'minute' };
  if (minutes < MINUTES_PER_DAY) return { value: Math.round(minutes / 60), unit: 'hour' };

  const days = Math.round(minutes / MINUTES_PER_DAY);
  if (days < 30) return { value: days, unit: 'day' };
  return { value: Math.round(days / 30), unit: 'month' };
}
