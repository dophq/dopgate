import type { SignInHour } from "~/services/types";

export type Outcome = "signedIn" | "failed";

/** One square of the Busy hours grid. */
export interface HourCell {
  /** From 0 for Monday to 6 for Sunday. */
  day: number;
  hour: number;
  signedIn: number;
  failed: number;
}

/** No sign-ins, four shades of more, and far above the rest. */
export type Shade = 0 | 1 | 2 | 3 | 4 | 5;

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** Under this many tries a grid of 168 squares is mostly noise. */
const ENOUGH_TRIES = 50;

/** Every hour of the week, Monday first, with zeros where nothing happened. */
export function hourCells(hours: SignInHour[]): HourCell[] {
  const cells = Array.from({ length: 7 * 24 }, (_, index) => ({
    day: Math.floor(index / 24),
    hour: index % 24,
    signedIn: 0,
    failed: 0,
  }));
  for (const { weekday, hour, signedIn, failed } of hours) {
    const cell = cells[(weekday - 1) * 24 + hour];
    if (cell) Object.assign(cell, { signedIn, failed });
  }
  return cells;
}

export function enoughTries(cells: HourCell[]): boolean {
  const tries = cells.reduce((sum, c) => sum + c.signedIn + c.failed, 0);
  return tries >= ENOUGH_TRIES;
}

/**
 * How dark each count gets. The four shades run up to the count that 95%
 * of the busy hours stay within. They stop below the busiest hour, and
 * below a jump to over four times as much among the busiest quarter, so an
 * attack of a few hours doesn't turn every other hour pale. An hour over
 * twice that count gets a fifth shade of its own.
 */
export function shader(counts: number[]): (count: number) => Shade {
  const busy = counts.filter((count) => count > 0).sort((a, b) => a - b);
  const quarter = Math.max(1, Math.floor(busy.length * 0.75));
  const jump = busy.findIndex(
    (count, index) => index >= quarter && count > (busy[index - 1] ?? 0) * 4,
  );
  const place = Math.min(
    Math.ceil(busy.length * 0.95) - 1,
    (jump === -1 ? busy.length - 1 : jump) - 1,
  );
  const usual = Math.max(4, busy[Math.max(place, 0)] ?? 0);
  return (count) => {
    if (count === 0) return 0;
    if (count > usual * 2) return 5;
    return Math.min(4, Math.ceil((count / usual) * 4)) as Shade;
  };
}

/** The hour with the most, or null when nothing happened. */
export function busiest(cells: HourCell[], outcome: Outcome): HourCell | null {
  const [first, ...rest] = cells;
  if (!first) return null;
  const top = rest.reduce(
    (best, cell) => (cell[outcome] > best[outcome] ? cell : best),
    first,
  );
  return top[outcome] > 0 ? top : null;
}

/** "03:00 to 04:00" */
export function hourSpan(hour: number): string {
  const clock = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
  return `${clock(hour)} to ${clock(hour + 1)}`;
}
