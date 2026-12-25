import { afterEach, describe, expect, it, vi } from "vitest";
import { signInsFixture } from "~/tests/fixtures";
import {
  axisTop,
  axisTops,
  chartBars,
  coveredDays,
  coveredTime,
  daySpan,
  methodShares,
  percentOf,
  reasonShares,
  recordsNote,
  standoutFailure,
} from "./signIns";

/** Bars for a run of days from December 1, with these many failures. */
function barsWith(failed: number[], recordsFrom = "2026-01-05T10:00:00Z") {
  return chartBars("30d", {
    unit: "day",
    bars: failed.map((count, index) => ({
      start: `2026-12-${String(index + 1).padStart(2, "0")}`,
      signedIn: 10,
      failed: count,
    })),
    recordsFrom,
  });
}

/** Empty bars starting on these days. */
const barsFrom = (starts: string[]) =>
  starts.map((start) => ({ start, signedIn: 0, failed: 0 }));

/** The Mondays of the weeks up to the one of December 21, 2026. */
const mondays = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(2026, 11, 21 - 7 * (count - 1 - index)))
      .toISOString()
      .slice(0, 10),
  );

const RECORDS = "2025-01-05T10:00:00Z";
const christmasEve = new Date(2026, 11, 24, 10);

/** An instant on a day in the test's own time zone. */
const localTime = (month: number, day: number, hour: number) =>
  new Date(2026, month - 1, day, hour).toISOString();

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("chartBars", () => {
  it("names a day the same west of UTC, where its UTC midnight is the day before", () => {
    vi.stubEnv("TZ", "America/New_York");
    const [bar] = chartBars("7d", signInsFixture());
    expect([bar?.label, bar?.title]).toEqual(["Fri", "Friday, December 18"]);
  });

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

  it("labels a few of 30 days and always today, with fewer on phones", () => {
    const bars = barsWith(Array.from({ length: 30 }, () => 0));
    expect(bars.map((bar) => bar.label).filter(Boolean)).toEqual([
      "Dec 1",
      "Dec 7",
      "Dec 13",
      "Dec 19",
      "Dec 25",
      "Today",
    ]);
    expect(bars.map((bar) => bar.narrowLabel).filter(Boolean)).toEqual([
      "Dec 1",
      "Dec 11",
      "Dec 21",
      "Now",
    ]);
  });

  it("leaves out a label that would touch the newest one", () => {
    const bars = chartBars("6m", {
      unit: "week",
      bars: barsFrom(mondays(26)),
      recordsFrom: RECORDS,
    });
    expect(bars.map((bar) => bar.label).filter(Boolean)).toEqual([
      "Jun 29",
      "Jul 27",
      "Aug 24",
      "Sep 21",
      "Oct 19",
      "Nov 16",
      "This week",
    ]);
  });

  it("calls the newest month by its name", () => {
    const bars = chartBars("12m", {
      unit: "month",
      bars: barsFrom(["2026-11-01", "2026-12-01"]),
      recordsFrom: RECORDS,
    });
    expect(bars.map((bar) => bar.label)).toEqual(["Nov", "Dec"]);
  });

  it.each([
    ["within a month", "2026-10-12", "October 12 to 18"],
    ["across two months", "2026-09-28", "September 28 to October 4"],
    ["still running", "2026-12-21", "December 21 to 24"],
  ])("names the days of a week %s", (_, start, title) => {
    const [bar] = chartBars(
      "3m",
      { unit: "week", bars: barsFrom([start]), recordsFrom: RECORDS },
      christmasEve,
    );
    expect(bar?.title).toBe(title);
  });

  it("names a week that started today by that one day", () => {
    const [bar] = chartBars(
      "3m",
      {
        unit: "week",
        bars: barsFrom(["2026-12-21"]),
        recordsFrom: RECORDS,
      },
      new Date(2026, 11, 21, 9),
    );
    expect(bar?.title).toBe("December 21");
  });

  it.each([
    ["week", "3m", ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]],
    ["month", "12m", ["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]],
  ] as const)(
    "shows a %s that the records start in as partial",
    (unit, range, starts) => {
      const bars = chartBars(range, {
        unit,
        bars: barsFrom([...starts]),
        recordsFrom: localTime(11, 19, 9),
      });
      expect(
        bars.slice(0, 3).map(({ recorded, partial }) => [recorded, partial]),
      ).toEqual([
        [false, false],
        [true, true],
        [true, false],
      ]);
    },
  );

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

describe("daySpan", () => {
  const start = new Date(2026, 11, 21);

  it.each([
    ["en-US", 24, "December 21 to 24"],
    ["en-GB", 24, "21 to 24 December"],
    ["ja-JP", 24, "12月21日 to 12月24日"],
    ["en-GB", 21, "21 December"],
  ])("in %s names December 21 to %i", (locale, day, text) => {
    expect(daySpan(start, new Date(2026, 11, day), locale)).toBe(text);
  });
});

describe("coveredTime", () => {
  const { bars } = signInsFixture();

  it.each([
    ["before the range", localTime(12, 1, 9), "in the last 7 days", false],
    ["inside the range", localTime(12, 20, 9), "since December 20", true],
    ["nowhere", null, "in the last 7 days", false],
  ])(
    "with records that start %s",
    (_, recordsFrom, during, recordsStartLate) => {
      expect(coveredTime("7d", { bars, recordsFrom }, christmasEve)).toEqual({
        during,
        recordsStartLate,
      });
    },
  );
});

describe("coveredDays", () => {
  it("runs from the first bar to today", () => {
    const bars = barsFrom(mondays(13));
    expect(coveredDays({ unit: "week", bars }, christmasEve)).toBe(
      "September 28 to December 24, by week",
    );
  });

  it("adds the years when it starts in another one", () => {
    const bars = barsFrom(["2026-02-01", "2027-01-01"]);
    expect(coveredDays({ unit: "month", bars }, new Date(2027, 0, 5))).toBe(
      "February 1, 2026 to January 5, 2027, by month",
    );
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
    [12_400, 15_000],
    [71, 80],
    [604, 800],
    [3200, 4000],
  ])("ends the axis for %i at %i", (max, top) => {
    expect(axisTop(max)).toBe(top);
  });
});

describe("axisTops", () => {
  it("keeps three failures low next to thousands of sign-ins", () => {
    expect(axisTops([{ signedIn: 3200, failed: 3 }])).toEqual({
      signedIn: 4000,
      failed: 400,
    });
  });

  it("makes room for more failures than a tenth", () => {
    expect(axisTops([{ signedIn: 10, failed: 71 }])).toEqual({
      signedIn: 10,
      failed: 80,
    });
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

describe("reasonShares", () => {
  const reason = (name: string, count: number) => ({ reason: name, count });

  it("says a sign-in that came back elsewhere finished in another browser", () => {
    expect(reasonShares([reason("browser_mismatch", 3)])[0]?.label).toBe(
      "Single sign-on: finished in another browser",
    );
  });

  it("adds up what comes after the five most common reasons", () => {
    const shares = reasonShares([
      reason("password", 656),
      reason("locked", 203),
      reason("account_not_found", 52),
      reason("domain_not_allowed", 41),
      reason("provider_unavailable", 26),
      reason("email_unverified", 9),
      reason("failed", 3),
    ]);
    expect(shares.slice(4).map(({ label, count }) => [label, count])).toEqual([
      ["Single sign-on: provider unavailable", 26],
      ["Other reasons", 12],
    ]);
  });

  it("leaves Other reasons out when there are only five", () => {
    const five = ["password", "locked", "failed", "a", "b"];
    expect(reasonShares(five.map((name) => reason(name, 1)))).toHaveLength(5);
  });

  it("still names a reason a newer server sends", () => {
    expect(reasonShares([reason("group_not_allowed", 1)])[0]?.label).toBe(
      "Single sign-on: group not allowed",
    );
  });
});
