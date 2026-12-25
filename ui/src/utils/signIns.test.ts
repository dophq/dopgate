import { describe, expect, it } from "vitest";
import { signInsFixture } from "~/tests/fixtures";
import {
  axisTop,
  chartBars,
  methodShares,
  percentOf,
  recordsNote,
  standoutFailure,
} from "./signIns";

/** Bars for a run of days from December 1, with these many failures. */
function barsWith(failed: number[], recordsFrom = "2026-01-05T10:00:00Z") {
  return chartBars("30d", {
    bars: failed.map((count, index) => ({
      start: `2026-12-${String(index + 1).padStart(2, "0")}`,
      signedIn: 10,
      failed: count,
    })),
    recordsFrom,
  });
}

/** An instant on a day in the test's own time zone. */
const localTime = (month: number, day: number, hour: number) =>
  new Date(2026, month - 1, day, hour).toISOString();

describe("chartBars", () => {
  it("names a week's bars by weekday, and the last one Today", () => {
    const bars = chartBars("7d", signInsFixture());
    expect(bars.map((bar) => bar.label)).toEqual([
      "Fri",
      "Sat",
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Today",
    ]);
  });

  it("labels every sixth of 30 days, and every twelfth on phones", () => {
    const bars = barsWith(Array.from({ length: 30 }, () => 0));
    const labelled = bars.filter((bar) => bar.label);
    expect(labelled.map((bar) => bar.label)).toEqual([
      "Dec 1",
      "Dec 7",
      "Dec 13",
      "Dec 19",
      "Dec 25",
    ]);
    expect(
      labelled.filter((bar) => !bar.wideOnly).map((bar) => bar.label),
    ).toEqual(["Dec 1", "Dec 13", "Dec 25"]);
  });

  it("marks only today as unfinished when the records go back far enough", () => {
    const bars = chartBars("7d", signInsFixture());
    expect(bars.filter((bar) => bar.partial).map((bar) => bar.key)).toEqual([
      "2026-12-24",
    ]);
  });

  it("tells days without records from the day they start on", () => {
    const bars = chartBars(
      "7d",
      signInsFixture({ recordsFrom: localTime(12, 20, 9) }),
    );
    expect(
      bars.slice(0, 4).map(({ recorded, partial }) => [recorded, partial]),
    ).toEqual([
      [false, false],
      [false, false],
      [true, true],
      [true, false],
    ]);
  });

  it("has no records at all on an empty audit log", () => {
    const bars = chartBars("7d", signInsFixture({ recordsFrom: null }));
    expect(bars.some((bar) => bar.recorded)).toBe(false);
  });
});

describe("axisTop", () => {
  it.each([
    [0, 2],
    [1, 2],
    [3, 4],
    [9, 10],
    [10, 10],
    [11, 20],
    [71, 80],
    [604, 800],
    [3200, 4000],
  ])("ends the axis for %i at %i", (max, top) => {
    expect(axisTop(max)).toBe(top);
  });
});

describe("standoutFailure", () => {
  it("picks the day with half again as many failures as any other", () => {
    expect(standoutFailure(barsWith([5, 30, 20]))?.failed).toBe(30);
  });

  it("picks none when the two worst days are close", () => {
    expect(standoutFailure(barsWith([5, 29, 20]))).toBeNull();
  });

  it("picks none when nothing failed", () => {
    expect(standoutFailure(barsWith([0, 0]))).toBeNull();
  });
});

describe("recordsNote", () => {
  const now = new Date(2026, 11, 24);

  it("names the day the records start when a third of the days are empty", () => {
    const from = localTime(12, 3, 9);
    const bars = barsWith([0, 0, 0, 0, 0, 0], from);
    expect(recordsNote(bars, from, now)).toBe("No records before December 3");
  });

  it("stays out of the way when fewer are empty", () => {
    const from = localTime(12, 2, 9);
    const bars = barsWith([0, 0, 0, 0, 0, 0], from);
    expect(recordsNote(bars, from, now)).toBeNull();
  });

  it("adds the year when it isn't this one", () => {
    const from = localTime(12, 3, 9);
    const bars = barsWith([0, 0, 0], from);
    expect(recordsNote(bars, from, new Date(2027, 0, 5))).toBe(
      "No records before December 3, 2026",
    );
  });
});

describe("percentOf", () => {
  it.each([
    [0, 0, "0%"],
    [0, 10, "0%"],
    [10, 10, "100%"],
    [1, 1000, "<1%"],
    [999, 1000, "99%"],
    [1702, 3038, "56%"],
  ])("shows %i of %i as %s", (part, whole, text) => {
    expect(percentOf(part, whole)).toBe(text);
  });
});

describe("methodShares", () => {
  it("lists single sign-on by provider", () => {
    const google = { id: "sso_1", name: "Google", preset: "google" };
    const shares = methodShares([
      { method: "sso", provider: google, count: 40 },
      { method: "otp", provider: null, count: 8 },
      { method: "sso", provider: null, count: 3 },
    ]);
    expect(shares.map((share) => share.label)).toEqual([
      "Google",
      "Email code",
      "Removed provider",
    ]);
  });
});
