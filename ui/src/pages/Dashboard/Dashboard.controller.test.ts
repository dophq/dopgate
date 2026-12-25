import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import * as adminApi from "~/services/admin.api";
import type { Overview } from "~/services/types";
import { useInvalidate } from "~/queries/invalidate";
import { mountController, settle } from "~/tests/mount-controller";
import { apiError, overviewFixture, signInAs } from "~/tests/fixtures";
import { useDashboardController } from "./Dashboard.controller";

vi.mock("~/services/admin.api");

beforeEach(() => {
  vi.clearAllMocks();
  signInAs();
});

afterEach(() => {
  vi.useRealTimers();
});

async function mountWith(overrides: Partial<Overview> = {}) {
  vi.mocked(adminApi.fetchOverview).mockResolvedValue(
    overviewFixture(overrides),
  );
  const { controller } = mountController(useDashboardController);
  await settle();
  return controller;
}

const newServer = (setup: Partial<Overview["setup"]> = {}) => ({
  setup: {
    rootEmail: "root@example.com",
    emailReady: false,
    appNamed: false,
    firstSignIn: false,
    hasAgent: false,
    ...setup,
  },
});

describe("useDashboardController", () => {
  it("shows the setup steps until a user has signed in", async () => {
    expect((await mountWith(newServer())).firstRun.value).toBe(true);
  });

  it("shows the totals once a user has signed in", async () => {
    const c = await mountWith(newServer({ firstSignIn: true }));
    expect(c.firstRun.value).toBe(false);
  });

  it("ticks off the steps that are done", async () => {
    const c = await mountWith(newServer({ appNamed: true }));
    expect(c.steps.value.map((step) => [step.title, step.done])).toEqual([
      ["Create the root account", true],
      ["Set up email", false],
      ["Name your app", true],
      ["Sign in your first user", false],
      ["Add an agent", false],
    ]);
  });

  it("doesn't count the agent step", async () => {
    const c = await mountWith(newServer());
    expect(
      c.steps.value.filter((step) => step.optional).map((step) => step.title),
    ).toEqual(["Add an agent"]);
  });

  it.each([
    [1132, 2481, "46% of users"],
    [3, 2481, "<1% of users"],
    [0, 0, "0% of users"],
  ])("gives %i active of %i users as a share", async (active, total, text) => {
    const c = await mountWith({
      users: { ...overviewFixture().users, active, total },
    });
    expect(c.tiles.value[1]?.note).toContain(text);
  });

  it("has nothing to show in the tiles while loading", () => {
    vi.mocked(adminApi.fetchOverview).mockReturnValue(new Promise(() => {}));
    const { controller: c } = mountController(useDashboardController);
    expect(c.tiles.value.map((tile) => tile.value)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(c.attention.value).toBeNull();
  });

  it("says when loading fails, and loads on another try", async () => {
    vi.mocked(adminApi.fetchOverview).mockRejectedValueOnce(
      apiError(500, "INTERNAL_ERROR"),
    );
    const { controller: c } = mountController(useDashboardController);
    await settle();
    expect(c.loadError.value).toBe(
      "The server returned an error. Try again, or check the server log.",
    );

    vi.mocked(adminApi.fetchOverview).mockResolvedValue(overviewFixture());
    await c.reload();
    expect(c.loadError.value).toBeNull();
    expect(c.overview.value?.users.total).toBe(2481);
  });

  it("keeps the numbers and says they may be old when a refresh fails", async () => {
    const c = await mountWith();
    expect(c.outdated.value).toBe(false);
    vi.mocked(adminApi.fetchOverview).mockRejectedValueOnce(
      apiError(500, "INTERNAL_ERROR"),
    );
    await c.reload();
    expect([c.outdated.value, c.loadError.value]).toEqual([true, null]);
    expect(c.overview.value?.users.total).toBe(2481);

    await c.reload();
    expect(c.outdated.value).toBe(false);
  });

  it("reads again every minute, and moves on to the next day", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 23, 59, 30) });
    vi.mocked(adminApi.fetchOverview).mockResolvedValue(overviewFixture());
    const { controller: c } = mountController(useDashboardController);
    await vi.advanceTimersByTimeAsync(0);
    expect(c.subtitle.value).toBe("Thursday, December 24");

    vi.mocked(adminApi.fetchOverview).mockResolvedValue(
      overviewFixture({ agents: { total: 39, used: 31, idle: [] } }),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.subtitle.value).toBe("Friday, December 25");
    expect(c.overview.value?.agents.total).toBe(39);
  });

  it("stops reading while the page is hidden, and starts when it's back", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 23, 58) });
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    onTestFinished(() => hidden.mockRestore());
    const show = (visible: boolean) => {
      hidden.mockReturnValue(!visible);
      document.dispatchEvent(new Event("visibilitychange"));
    };
    vi.mocked(adminApi.fetchOverview).mockResolvedValue(overviewFixture());
    const { controller: c } = mountController(useDashboardController);
    show(false);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(adminApi.fetchOverview).toHaveBeenCalledTimes(1);

    show(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(adminApi.fetchOverview).toHaveBeenCalledTimes(2);
    expect(c.subtitle.value).toBe("Friday, December 25");
  });

  it("asks for the email password again when the saved one can't be read", async () => {
    const c = await mountWith(newServer());
    expect(c.steps.value[1]?.text).toBe(
      "The saved password for smtp.acme.dev can't be read. Enter it again.",
    );
  });

  it("asks again after a write anywhere in the console", async () => {
    vi.mocked(adminApi.fetchOverview).mockResolvedValue(overviewFixture());
    const { controller } = mountController(() => ({
      dashboard: useDashboardController(),
      invalidate: useInvalidate(),
    }));
    await settle();
    vi.mocked(adminApi.fetchOverview).mockResolvedValue(
      overviewFixture({ agents: { total: 39, used: 31, idle: [] } }),
    );
    await controller.invalidate.agentsChanged();
    expect(controller.dashboard.overview.value?.agents.total).toBe(39);
  });
});
