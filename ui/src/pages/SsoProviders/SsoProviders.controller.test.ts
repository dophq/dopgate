import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import type { SsoProviderList } from "~/services/types";
import { mountController, settle } from "~/tests/mount-controller";
import {
  CALLBACK_URL,
  signInAs,
  ssoPresets,
  ssoProviderFixture,
} from "~/tests/fixtures";
import { useSsoProvidersController } from "./SsoProviders.controller";

vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("~/services/admin.api");

async function mountWith(overrides: Partial<SsoProviderList> = {}) {
  vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
    callbackUrl: CALLBACK_URL,
    canStoreSecrets: true,
    publicUrlSecure: true,
    providers: [],
    ...overrides,
  });
  signInAs();
  const { controller } = mountController(useSsoProvidersController);
  await settle();
  return controller;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(adminApi.fetchSsoPresets).mockResolvedValue(ssoPresets);
});

describe("useSsoProvidersController", () => {
  it("tells providers that are on, off and untested apart", async () => {
    const c = await mountWith({
      providers: [
        ssoProviderFixture({ id: "a" }),
        ssoProviderFixture({ id: "b", enabled: false }),
        ssoProviderFixture({ id: "c", enabled: false, testedAt: null }),
      ],
    });
    expect(c.rows.value.map((row) => row.state)).toEqual([
      "on",
      "off",
      "untested",
    ]);
    expect(c.rows.value[2]?.lastTest).toBe("Never");
  });

  it("names the kind of provider only when its label doesn't", async () => {
    const c = await mountWith({
      providers: [
        ssoProviderFixture({ displayName: "Acme SSO" }),
        ssoProviderFixture({ id: "b", displayName: "Keycloak" }),
      ],
    });
    expect(c.rows.value.map((row) => row.kind)).toEqual(["Keycloak", null]);
  });

  it("keeps the list on screen when reading it again fails", async () => {
    const c = await mountWith({ providers: [ssoProviderFixture()] });
    vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(new TypeError());
    await c.reload();
    expect(c.loadError.value).toBeNull();
    expect(c.rows.value).toHaveLength(1);
  });
});
