import { describe, expect, it } from "vitest";
import { busiest, enoughTries, hourCells, hourSpan, shader } from "./busyHours";

const hour = (weekday: number, at: number, signedIn: number, failed = 0) => ({
  weekday,
  hour: at,
  signedIn,
  failed,
});

describe("hourCells", () => {
  it("puts Monday midnight first and the last hour of Sunday last", () => {
    const cells = hourCells([hour(1, 0, 5), hour(7, 23, 8, 2)]);
    expect([cells.length, cells[0], cells[167]]).toEqual([
      168,
      { day: 0, hour: 0, signedIn: 5, failed: 0 },
      { day: 6, hour: 23, signedIn: 8, failed: 2 },
    ]);
  });

  it("fills the hours the server leaves out with zeros", () => {
    expect(hourCells([hour(1, 0, 5)])[1]).toEqual({
      day: 0,
      hour: 1,
      signedIn: 0,
      failed: 0,
    });
  });
});

describe("enoughTries", () => {
  it.each([
    [30, 20, true],
    [30, 19, false],
  ])("with %i sign-ins and %i failures is %s", (signedIn, failed, enough) => {
    expect(enoughTries(hourCells([hour(3, 9, signedIn, failed)]))).toBe(enough);
  });
});

describe("shader", () => {
  /** Forty hours with 10, 20, 30 and so on. 95% of them stay within 380. */
  const steady = Array.from({ length: 40 }, (_, index) => (index + 1) * 10);

  it("runs four shades up to the count 95% stay within", () => {
    const shade = shader(steady);
    expect([1, 95, 96, 190, 191, 285, 286, 380, 400].map(shade)).toEqual([
      1, 1, 2, 2, 3, 3, 4, 4, 4,
    ]);
  });

  it("leaves an hour in which nothing happened without a shade", () => {
    expect(shader(steady)(0)).toBe(0);
  });

  it("sets an hour over twice the usual apart", () => {
    const shade = shader(steady);
    expect([760, 761].map(shade)).toEqual([4, 5]);
  });

  it("keeps all four shades for the rest when one hour explodes", () => {
    const shade = shader([...steady, 90_000]);
    expect([90, 190, 290, 390, 90_000].map(shade)).toEqual([1, 2, 3, 4, 5]);
  });

  it("tells the other hours apart after an attack of three hours", () => {
    const shade = shader([...steady, 90_000, 90_000, 90_000]);
    expect([90, 390, 90_000].map(shade)).toEqual([1, 4, 5]);
  });

  it("doesn't call every working hour far above usual when nights are quiet", () => {
    const nights = Array.from({ length: 100 }, () => 5);
    const days = Array.from({ length: 68 }, () => 100);
    expect([5, 100].map(shader([...nights, ...days]))).toEqual([1, 4]);
  });

  it("isn't fooled by a spike among only a few busy hours", () => {
    expect([10, 64].map(shader([8, 10, 64]))).toEqual([4, 5]);
  });

  it("keeps one or two failures pale on a quiet server", () => {
    expect([1, 2].map(shader([1, 1, 2, 1]))).toEqual([1, 2]);
  });
});

describe("busiest", () => {
  const cells = hourCells([hour(3, 3, 0, 64), hour(3, 10, 666, 4)]);

  it.each([
    ["signedIn", 10],
    ["failed", 3],
  ] as const)("finds the hour with the most %s", (outcome, at) => {
    expect(busiest(cells, outcome)).toMatchObject({ day: 2, hour: at });
  });

  it("finds none when nothing failed", () => {
    expect(busiest(hourCells([hour(3, 10, 666)]), "failed")).toBeNull();
  });
});

describe("hourSpan", () => {
  it("ends the last hour of the day at midnight", () => {
    expect(hourSpan(23)).toBe("23:00 to 00:00");
  });
});
