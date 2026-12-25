import type { SignInMethodCount, SignInRange, SignIns } from "~/services/types";
import { formatSignInMethod } from "./format";

/** One bar of the sign-ins chart, ready to draw. */
export interface ChartBar {
  key: string;
  /** Under the axis. Empty where a label would touch its neighbour. */
  label: string;
  /** The label is left out on phones, where fewer fit. */
  wideOnly: boolean;
  /** The bar's full date, for the tooltip and the table. */
  title: string;
  signedIn: number;
  failed: number;
  /** Still running, or cut off by where the records start. */
  partial: boolean;
  /** False when the audit log doesn't go back this far. */
  recorded: boolean;
}

export interface Share {
  key: string;
  label: string;
  count: number;
}

export const RANGE_LABELS: Record<SignInRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
};

const BEFORE: Record<SignInRange, string> = {
  "7d": "the week before",
  "30d": "the 30 days before",
};

/** What the numbers of the time before are called. */
export function previousLabel(range: SignInRange): string {
  return BEFORE[range];
}

/** One label every this many bars: on wide screens, and on phones. */
const LABEL_EVERY: Record<SignInRange, [wide: number, narrow: number]> = {
  "7d": [1, 1],
  "30d": [6, 12],
};

/** `YYYY-MM-DD` as local midnight. `new Date(day)` would read it as UTC. */
function localDay(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

function dayAfter(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
}

function axisLabel(range: SignInRange, day: Date, last: boolean): string {
  if (range === "7d")
    return last
      ? "Today"
      : day.toLocaleDateString(undefined, { weekday: "short" });
  return day.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** The bars of a read, oldest first. */
export function chartBars(
  range: SignInRange,
  { bars, recordsFrom }: Pick<SignIns, "bars" | "recordsFrom">,
): ChartBar[] {
  const [wide, narrow] = LABEL_EVERY[range];
  const from = recordsFrom === null ? null : new Date(recordsFrom);
  return bars.map((bar, index) => {
    const start = localDay(bar.start);
    const last = index === bars.length - 1;
    const recorded = from !== null && from < dayAfter(start);
    return {
      key: bar.start,
      label: index % wide === 0 ? axisLabel(range, start, last) : "",
      wideOnly: index % narrow !== 0,
      title: start.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }),
      signedIn: bar.signedIn,
      failed: bar.failed,
      partial: last || (recorded && from > start),
      recorded,
    };
  });
}

/**
 * The top of an axis for values up to `max`: the next 2, 4, 6, 8 or 10
 * times a power of ten, so the line halfway up is a whole number too.
 */
export function axisTop(max: number): number {
  if (max <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 4, 6, 8, 10].find((s) => s * power >= max) ?? 10;
  return step * power === 1 ? 2 : step * power;
}

/**
 * The bar whose failures stand out: at least half again as many as any
 * other. Only that one gets its number written above it.
 */
export function standoutFailure(bars: ChartBar[]): ChartBar | null {
  const [first, second] = [...bars].sort((a, b) => b.failed - a.failed);
  if (!first || first.failed === 0) return null;
  return first.failed >= (second?.failed ?? 0) * 1.5 ? first : null;
}

/** A share of a whole for a narrow column: never 0% or 100% by rounding. */
export function percentOf(part: number, whole: number): string {
  if (part === 0 || whole === 0) return "0%";
  if (part === whole) return "100%";
  const percent = Math.round((part / whole) * 100);
  return percent === 0 ? "<1%" : `${Math.min(percent, 99)}%`;
}

/** Methods by the name people know them by, one entry per provider. */
export function methodShares(methods: SignInMethodCount[]): Share[] {
  return methods.map(({ method, provider, count }) => ({
    key: provider?.id ?? method,
    label:
      method === "sso"
        ? (provider?.name ?? "Removed provider")
        : formatSignInMethod(method),
    count,
  }));
}

/** How many bars at the start have no records behind them. */
export function unrecordedBars(bars: ChartBar[]): number {
  return bars.filter((bar) => !bar.recorded).length;
}

/**
 * The line for the empty start of a chart, such as "No records before
 * November 19". Null when that part is under a third of the chart, where
 * the line has no room.
 */
export function recordsNote(
  bars: ChartBar[],
  recordsFrom: string | null,
  now = new Date(),
): string | null {
  if (recordsFrom === null || unrecordedBars(bars) < bars.length / 3)
    return null;
  const from = new Date(recordsFrom);
  const day = from.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: from.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
  return `No records before ${day}`;
}

/** The zone days start in. Some browsers can't tell; then it's UTC. */
export function browserTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
