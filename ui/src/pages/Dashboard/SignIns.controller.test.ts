import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import type { SignIns } from "~/services/types";
import { deferred, mountController, settle } from "~/tests/mount-controller";
import { apiError, signInAs, signInsFixture } from "~/tests/fixtures";
import { useSignInsController } from "./SignIns.controller";

vi.mock("~/services/admin.api");

const fetchSignIns = vi.mocked(adminApi.fetchSignIns);

beforeEach(() => {
  vi.clearAllMocks();
  signInAs();
  fetchSignIns.mockResolvedValue(signInsFixture());
});

async function mounted() {
  const { controller } = mountController(useSignInsController);
  await settle();
  return controller;
}

describe("useSignInsController", () => {
  it("opens on a week, in the browser's time zone", async () => {
    vi.spyOn(
      Intl.DateTimeFormat.prototype,
      "resolvedOptions",
    ).mockReturnValueOnce({
      timeZone: "Asia/Jakarta",
    } as Intl.ResolvedDateTimeFormatOptions);
    await mounted();
    expect(fetchSignIns.mock.calls.map((call) => call.slice(0, 2))).toEqual([
      ["7d", "Asia/Jakarta"],
    ]);
  });

  it("keeps the week on screen, labelled as a week, while 30 days load", async () => {
    const c = await mounted();
    const slow = deferred<SignIns>();
    fetchSignIns.mockReturnValueOnce(slow.promise);
    c.range.value = "30d";
    await settle();
    expect([c.switching.value, c.signIns.value?.before]).toEqual([
      true,
      "the week before",
    ]);

    slow.resolve(signInsFixture({ signedIn: 12_926 }));
    await settle();
    expect([
      c.switching.value,
      c.signIns.value?.before,
      c.signIns.value?.signedIn,
    ]).toEqual([false, "the 30 days before", 12_926]);
  });

  it("says so when a range can't be loaded, and loads that range again", async () => {
    const c = await mounted();
    fetchSignIns.mockRejectedValueOnce(apiError(500, "INTERNAL_ERROR"));
    c.range.value = "30d";
    await settle();
    expect(c.loadError.value).not.toBeNull();

    await c.reload();
    await settle();
    expect([c.loadError.value, fetchSignIns.mock.lastCall?.[0]]).toEqual([
      null,
      "30d",
    ]);
  });

  it("names the range when nobody signed in", async () => {
    fetchSignIns.mockResolvedValue(signInsFixture({ signedIn: 0, failed: 0 }));
    const c = await mounted();
    c.range.value = "30d";
    await settle();
    expect([c.signIns.value?.empty, c.signIns.value?.during]).toEqual([
      true,
      "in the last 30 days",
    ]);
  });

  it("still shows the chart when every try failed", async () => {
    fetchSignIns.mockResolvedValue(signInsFixture({ signedIn: 0, failed: 4 }));
    expect((await mounted()).signIns.value?.empty).toBe(false);
  });
});
