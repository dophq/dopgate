import { describe, expect, it } from "vitest";
import { formatCountdown, formatRelativeTime } from "./format";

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
