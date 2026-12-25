import type { Role, Session } from "~/services/types";

/** An RFC 3339 timestamp as a short age, e.g. `2h ago`. */
export function formatRelativeTime(
  iso: string | null,
  now: Date = new Date(),
): string {
  if (!iso) return "Never";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "Unknown";
  const seconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

const DAY = 86_400_000;

function startOfDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

/** When something happened, for a feed: `2h ago`, `Yesterday`, `Dec 18`. */
export function formatFeedTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (now.getTime() - date.getTime() < DAY) return formatRelativeTime(iso, now);
  // Rounded, because a day is 23 or 25 hours long when the clocks change.
  if (Math.round((startOfDay(now) - startOfDay(date)) / DAY) === 1)
    return "Yesterday";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/** Whole days since a timestamp. */
export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - new Date(iso).getTime()) / DAY),
  );
}

/** `1 day`, `43 days`, `2,914 days`. */
export function formatCount(
  count: number,
  one: string,
  many: string = `${one}s`,
): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** The time left until a timestamp, rounded up: `12 minutes`, `3 hours`. */
export function formatTimeLeft(iso: string, now: Date = new Date()): string {
  const left = new Date(iso).getTime() - now.getTime();
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  if (minutes < 60) return formatCount(minutes, "minute");
  const hours = Math.ceil(minutes / 60);
  return hours < 48
    ? formatCount(hours, "hour")
    : formatCount(Math.ceil(hours / 24), "day");
}

/** An RFC 3339 timestamp in the browser locale, e.g. `Nov 9, 2026, 10:04 AM`. */
export function formatDateTime(iso: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The day of an RFC 3339 timestamp, e.g. `Nov 9, 2026`. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const ROLE_LABELS: Record<Role, string> = {
  root: "Root",
  admin: "Admin",
};

export function formatRole(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}

const METHOD_LABELS: Record<Session["method"], string> = {
  password: "Password",
  otp: "Email code",
  sso: "Single sign-on",
};

export function formatSignInMethod(method: Session["method"]): string {
  return METHOD_LABELS[method] ?? method;
}

/** A short name for the device behind a session, from its user agent. */
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const browser =
    [
      ["Edg/", "Edge"],
      ["Firefox/", "Firefox"],
      ["Chrome/", "Chrome"],
      ["Safari/", "Safari"],
      ["curl/", "curl"],
    ].find(([needle]) => userAgent.includes(needle as string))?.[1] ?? null;
  const os =
    [
      ["iPhone", "iOS"],
      ["iPad", "iPadOS"],
      ["Android", "Android"],
      ["Mac OS X", "macOS"],
      ["Windows", "Windows"],
      ["Linux", "Linux"],
    ].find(([needle]) => userAgent.includes(needle as string))?.[1] ?? null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? userAgent.slice(0, 60);
}

/** A wait in seconds as a clock, e.g. `0:45` or `12:05`. */
export function formatCountdown(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const rest = String(whole % 60).padStart(2, "0");
  return `${Math.floor(whole / 60)}:${rest}`;
}
