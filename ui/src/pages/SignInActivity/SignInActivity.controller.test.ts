import { reactive } from "vue";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import { mountController, settle } from "~/tests/mount-controller";
import { apiError, signInAs, signInsFixture } from "~/tests/fixtures";
import { useSignInActivityController } from "./SignInActivity.controller";

const { replace, address } = vi.hoisted(() => ({
  replace: vi.fn(),
  address: {} as { route: { query: Record<string, string> } },
}));
vi.mock("vue-router", () => ({
  useRouter: () => ({ replace }),
  useRoute: () => address.route,
}));
vi.mock("~/services/admin.api");

const fetchSignIns = vi.mocked(adminApi.fetchSignIns);

beforeEach(() => {
  vi.clearAllMocks();
  signInAs();
  address.route = reactive({ query: {} });
  replace.mockImplementation(({ query }) => {
    address.route.query = query;
  });
  fetchSignIns.mockResolvedValue(signInsFixture());
});

async function mounted() {
  const { controller } = mountController(useSignInActivityController);
  await settle();
  return controller;
}

const rangesAsked = () => fetchSignIns.mock.calls.map(([range]) => range);

describe("useSignInActivityController", () => {
  it("opens on 3 months", async () => {
    await mounted();
    expect(rangesAsked()).toEqual(["3m"]);
  });

  it("opens on the range in the address", async () => {
    address.route.query = { range: "12m" };
    await mounted();
    expect(rangesAsked()).toEqual(["12m"]);
  });

  it.each(["7d", "5y"])(
    "opens on 3 months when the address says %s, which isn't a choice here",
    async (range) => {
      address.route.query = { range };
      await mounted();
      expect(rangesAsked()).toEqual(["3m"]);
    },
  );

  it("keeps a picked range in the address and loads it", async () => {
    const c = await mounted();
    c.range.value = "6m";
    await settle();
    expect(replace).toHaveBeenCalledWith({ query: { range: "6m" } });
    expect(rangesAsked()).toEqual(["3m", "6m"]);
  });

  it("doesn't count again when the tab comes back", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    mountController(useSignInActivityController);
    await vi.advanceTimersByTimeAsync(300_000);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(rangesAsked()).toEqual(["3m"]);
  });

  it("loads the same range again after an error", async () => {
    address.route.query = { range: "12m" };
    fetchSignIns.mockRejectedValueOnce(apiError(500, "INTERNAL_ERROR"));
    const c = await mounted();
    expect(c.loadError.value).not.toBeNull();

    await c.reload();
    await settle();
    expect([c.loadError.value, rangesAsked()]).toEqual([null, ["12m", "12m"]]);
  });

  it("names a bar after what it covers", async () => {
    fetchSignIns.mockResolvedValue(
      signInsFixture({
        unit: "month",
        bars: [{ start: "2026-12-01", signedIn: 1, failed: 0 }],
      }),
    );
    expect((await mounted()).activity.value?.unitName).toBe("Month");
  });
});
