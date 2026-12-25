import type {
  SignInMethodCount,
  SignInRange,
  SignInReasonCount,
  SignIns,
} from "~/services/types";
import { formatSignInMethod } from "./format";

/** One bar of the sign-ins chart, ready to draw. */
export interface ChartBar {
  key: string;
  /** Under the axis. Empty where a label would touch its neighbour. */
  label: string;
  /** The same on phones, where fewer labels fit. */
  narrowLabel: string;
  /** The dates the bar covers, for the tooltip and the table. */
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
  "3m": "3 months",
  "6m": "6 months",
  "12m": "12 months",
};

/** Ranges as choices for a DgSegment. */
export function rangeOptions(...ranges: SignInRange[]) {
  return ranges.map((value) => ({ value, label: RANGE_LABELS[value] }));
}

/** What the numbers of the time before a range are called. */
export function previousLabel(range: SignInRange): string {
  return range === "7d"
    ? "the week before"
    : `the ${RANGE_LABELS[range]} before`;
}

/** One label every this many bars: on wide screens, and on phones. */
const LABEL_EVERY: Record<SignInRange, [wide: number, narrow: number]> = {
  "7d": [1, 1],
  "30d": [6, 10],
  "3m": [2, 6],
  "6m": [4, 9],
  "12m": [1, 3],
};

type Unit = SignIns["unit"];

/** `YYYY-MM-DD` as local midnight. `new Date(day)` would read it as UTC. */
function localDay(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** When the bar after the one starting on `start` begins. */
function nextStart(start: Date, unit: Unit): Date {
  const [year, month, day] = [
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
  ];
  if (unit === "month") return new Date(year, month + 1, 1);
  return new Date(year, month, day + (unit === "week" ? 7 : 1));
}

/**
 * The days from `start` to `end`, naming the month once when both are in
 * it: "December 21 to 24", or "21 to 24 December" where the day comes first.
 */
export function daySpan(start: Date, end: Date, locale?: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
  });
  const [from, to] = [format.format(start), format.format(end)];
  if (from === to) return from;
  if (start.getMonth() === end.getMonth()) {
    const [first, last] = [start, end].map((date) => String(date.getDate()));
    if (from.endsWith(` ${first}`)) return `${from} to ${last}`;
    if (from.startsWith(`${first} `)) return `${first} to ${to}`;
  }
  return `${from} to ${to}`;
}

function axisLabel(range: SignInRange, unit: Unit, start: Date): string {
  if (range === "7d")
    return start.toLocaleDateString(undefined, { weekday: "short" });
  if (unit === "month")
    return start.toLocaleDateString(undefined, { month: "short" });
  return start.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/**
 * What the newest bar is called on the axis, wide and narrow. A month keeps
 * its name.
 */
const NEWEST: Partial<Record<SignInRange, [wide: string, narrow: string]>> = {
  "7d": ["Today", "Today"],
  "30d": ["Today", "Now"],
  "3m": ["This week", "Now"],
  "6m": ["This week", "Now"],
};

/** The dates a bar covers. The week that is still running ends today. */
function barTitle(start: Date, unit: Unit, now: Date): string {
  if (unit === "month")
    return start.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    });
  if (unit === "day")
    return start.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  const sunday = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 6,
  );
  return daySpan(start, sunday < now ? sunday : now);
}

/** The bars of a read, oldest first. */
export function chartBars(
  range: SignInRange,
  { unit, bars, recordsFrom }: Pick<SignIns, "unit" | "bars" | "recordsFrom">,
  now = new Date(),
): ChartBar[] {
  const from = recordsFrom === null ? null : new Date(recordsFrom);
  const newest = bars.length - 1;
  return bars.map((bar, index) => {
    const start = localDay(bar.start);
    const recorded = from !== null && from < nextStart(start, unit);
    const [label, narrowLabel] = LABEL_EVERY[range].map((every, width) => {
      const name = NEWEST[range]?.[width];
      if (index === newest && name) return name;
      // The newest bar always has its label, so the one before keeps clear.
      const shown =
        index === newest ||
        (index % every === 0 && newest - index >= every / 2);
      return shown ? axisLabel(range, unit, start) : "";
    }) as [string, string];
    return {
      key: bar.start,
      label,
      narrowLabel,
      title: barTitle(start, unit, now),
      signedIn: bar.signedIn,
      failed: bar.failed,
      partial: index === newest || (recorded && from > start),
      recorded,
    };
  });
}

/** The days a read covers, e.g. "September 28 to December 24, by week". */
export function coveredDays(
  { unit, bars }: Pick<SignIns, "unit" | "bars">,
  now = new Date(),
): string {
  const first = bars[0];
  if (!first) return "";
  const start = localDay(first.start);
  const year =
    start.getFullYear() === now.getFullYear() ? undefined : "numeric";
  const [from, to] = [start, now].map((date) =>
    date.toLocaleDateString(undefined, { month: "long", day: "numeric", year }),
  );
  return `${from} to ${to}, by ${unit}`;
}

const AXIS_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 10];

/**
 * The top of an axis for values up to `max`: the next round number whose
 * half is a whole number too, because a line runs there.
 */
export function axisTop(max: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  const tops = AXIS_STEPS.map((step) => step * power);
  return (
    tops.find((top) => top >= max && Number.isInteger(top / 2)) ?? power * 10
  );
}

/**
 * The tops of the two plots. The one for failures is never under a tenth of
 * the other, so a handful on a busy server doesn't look like a burst.
 */
export function axisTops(bars: Pick<ChartBar, "signedIn" | "failed">[]): {
  signedIn: number;
  failed: number;
} {
  const signedIn = axisTop(Math.max(0, ...bars.map((bar) => bar.signedIn)));
  return {
    signedIn,
    failed: axisTop(Math.max(signedIn / 10, ...bars.map((bar) => bar.failed))),
  };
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

/** The day the records start, with the year when it isn't this one. */
function recordsStart(recordsFrom: string, now: Date): string {
  const from = new Date(recordsFrom);
  return from.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: from.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/**
 * The time a read speaks for, for the lines that say there is nothing: "in
 * the last 3 months", or "since December 18" when the records start later
 * than the range.
 */
export function coveredTime(
  range: SignInRange,
  { bars, recordsFrom }: Pick<SignIns, "bars" | "recordsFrom">,
  now = new Date(),
): { during: string; recordsStartLate: boolean } {
  const first = bars[0];
  return recordsFrom !== null &&
    first &&
    new Date(recordsFrom) > localDay(first.start)
    ? {
        during: `since ${recordsStart(recordsFrom, now)}`,
        recordsStartLate: true,
      }
    : {
        during: `in the last ${RANGE_LABELS[range]}`,
        recordsStartLate: false,
      };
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
  return `No records before ${recordsStart(recordsFrom, now)}`;
}

const REASONS: Record<string, string> = {
  password: "Wrong password",
  locked: "Account locked",
  browser_mismatch: "Single sign-on: finished in another browser",
  account_not_found: "Single sign-on: no account",
  domain_not_allowed: "Single sign-on: domain not allowed",
  provider_unavailable: "Single sign-on: provider unavailable",
  account_disabled: "Single sign-on: account turned off",
  email_unverified: "Single sign-on: email not verified",
  failed: "Single sign-on: something went wrong",
};

const REASONS_SHOWN = 5;

/** The five most common reasons, and the rest added up. */
export function reasonShares(reasons: SignInReasonCount[]): Share[] {
  const shares = reasons.slice(0, REASONS_SHOWN).map(({ reason, count }) => ({
    key: reason,
    label: REASONS[reason] ?? `Single sign-on: ${reason.replaceAll("_", " ")}`,
    count,
  }));
  const rest = reasons
    .slice(REASONS_SHOWN)
    .reduce((sum, { count }) => sum + count, 0);
  return rest === 0
    ? shares
    : [...shares, { key: "other", label: "Other reasons", count: rest }];
}

/** The zone days start in. Some browsers can't tell; then it's UTC. */
export function browserTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
