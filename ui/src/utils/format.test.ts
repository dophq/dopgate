import { describe, expect, it } from "vitest";
import {
  formatCountdown,
  formatFeedTime,
  formatRelativeTime,
  formatTimeLeft,
} from "./format";

describe("formatCountdown", () => {
  it.each([
    [60, "1:00"],
    [59, "0:59"],
    [5, "0:05"],
    [0, "0:00"],
    [3599, "59:59"],
    [-3, "0:00"],
  ])("shows %i seconds as %s", (seconds, text) => {
    expect(formatCountdown(seconds)).toBe(text);
  });
});

describe("formatRelativeTime", () => {
  it.each([
    ["2026-12-24T11:59:15Z", "just now"],
    ["2026-12-24T11:59:01Z", "just now"],
    ["2026-12-24T11:59:00Z", "1m ago"],
  ])("counts minutes only from a full one: %s is %s", (iso, text) => {
    expect(formatRelativeTime(iso, new Date("2026-12-24T12:00:00Z"))).toBe(
      text,
    );
  });
});

describe("formatFeedTime", () => {
  // Local times, because "yesterday" is a day in the reader's time zone.
  const at = (text: string) => new Date(text);

  it.each([
    ["2026-12-24T09:00:00", "2026-12-24T11:00:00", "2h ago"],
    ["2026-12-23T23:00:00", "2026-12-24T01:00:00", "2h ago"],
    ["2026-12-23T09:00:00", "2026-12-24T11:00:00", "Yesterday"],
    ["2026-12-22T23:00:00", "2026-12-24T01:00:00", "Dec 22"],
    ["2025-12-18T09:00:00", "2026-12-24T11:00:00", "Dec 18, 2025"],
  ])("shows %s, read at %s, as %s", (then, now, text) => {
    expect(formatFeedTime(at(then).toISOString(), at(now))).toBe(text);
  });
});

describe("formatTimeLeft", () => {
  it.each([
    ["2026-12-24T12:11:01Z", "12 minutes"],
    ["2026-12-24T12:00:30Z", "1 minute"],
    ["2026-12-24T11:59:00Z", "1 minute"],
    ["2026-12-24T12:59:30Z", "1 hour"],
    ["2026-12-24T14:01:00Z", "3 hours"],
    ["2026-12-26T12:00:00Z", "2 days"],
  ])("rounds the time until %s up to %s", (iso, text) => {
    expect(formatTimeLeft(iso, new Date("2026-12-24T12:00:00Z"))).toBe(text);
  });
});
