import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import type { SsoProvider, SsoProviderList } from "~/services/types";
import { mountController, settle } from "~/tests/mount-controller";
import {
  apiError,
  CALLBACK_URL,
  signInAs,
  ssoPresets,
  ssoProviderFixture,
} from "~/tests/fixtures";
import { useSsoProviderController } from "./SsoProvider.controller";

const { push, replace, route } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  route: {
    params: { id: "sso_acme" } as Record<string, string>,
    query: {} as Record<string, string>,
  },
}));
vi.mock("vue-router", () => ({
  useRouter: () => ({ push, replace }),
  useRoute: () => route,
}));
vi.mock("~/services/admin.api");

const TEST_URL = "https://auth.example.com/api/v1/auth/sso/go?ticket=t";

let stored: SsoProvider;
let leave: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  route.query = {};
  leave = vi.spyOn(window.location, "assign").mockImplementation(() => {});
  vi.mocked(adminApi.fetchSsoPresets).mockResolvedValue(ssoPresets);
  vi.mocked(adminApi.startSsoTest).mockResolvedValue({ url: TEST_URL });
  vi.mocked(adminApi.updateSsoProvider).mockImplementation(
    async (_id, changes) => (stored = { ...stored, ...changes }),
  );
});
afterEach(() => {
  leave.mockRestore();
  window.history.replaceState(null, "");
});

async function mountWith(
  provider: Partial<SsoProvider> = {},
  server: Partial<SsoProviderList> = {},
) {
  stored = ssoProviderFixture(provider);
  vi.mocked(adminApi.fetchSsoProviders).mockImplementation(async () => ({
    callbackUrl: CALLBACK_URL,
    canStoreSecrets: true,
    publicUrlSecure: true,
    providers: [stored],
    ...server,
  }));
  signInAs();
  const { controller } = mountController(useSsoProviderController);
  await settle();
  return controller;
}

const sent = () => vi.mocked(adminApi.updateSsoProvider).mock.calls[0]?.[1];

describe("coming back from a test", () => {
  it("shows a passed test and drops it from the address", async () => {
    route.query = { tested: "1" };
    const c = await mountWith({ enabled: false });
    expect(c.justTested.value).toBe(true);
    expect(replace).toHaveBeenCalledWith({
      name: "sso-provider",
      params: { id: "sso_acme" },
    });
  });

  it("doesn't believe an address that says a test passed", async () => {
    route.query = { tested: "1" };
    const c = await mountWith({ enabled: false, testedAt: null });
    expect(c.justTested.value).toBe(false);
    expect(c.state.value).toBe("untested");
  });

  it("explains a failed retest and keeps the provider on", async () => {
    route.query = { error: "failed" };
    const c = await mountWith();
    expect(c.failure.value?.title).toBe("Keycloak turned down the sign-in");
    expect(c.state.value).toBe("on");
  });

  it("says why the add page couldn't start the test, once", async () => {
    window.history.replaceState({ testError: "No answer." }, "");
    const c = await mountWith({ enabled: false, testedAt: null });
    expect(c.error.value).toBe("No answer.");
    expect(window.history.state.testError).toBeNull();
  });
});

describe("testing and turning on", () => {
  it("leaves for the provider", async () => {
    const c = await mountWith({ enabled: false, testedAt: null });
    await c.test();
    expect(adminApi.startSsoTest).toHaveBeenCalledWith("sso_acme");
    expect(leave).toHaveBeenCalledWith(TEST_URL);
  });

  it("can test again after the browser restores the page", async () => {
    const c = await mountWith({ enabled: false, testedAt: null });
    await c.test();
    expect(c.busy.value).toBe("test");
    window.dispatchEvent(
      Object.assign(new Event("pageshow"), { persisted: true }),
    );
    expect(c.busy.value).toBeNull();
  });

  it("turns the provider on and clears the old failure", async () => {
    route.query = { error: "cancelled" };
    const c = await mountWith({ enabled: false });
    await c.turnOn();
    expect(sent()).toEqual({ enabled: true });
    expect(c.state.value).toBe("on");
    expect(c.failure.value).toBeNull();
  });

  it.each([
    [
      {},
      { publicUrlSecure: false },
      "Set an https:// address for Dopgate first.",
    ],
    [
      { secretReadable: false },
      { canStoreSecrets: false },
      "Set a service key first.",
    ],
    [{ secretReadable: false }, {}, "Enter the client secret again first."],
  ])("won't test with %o and %o", async (provider, server, why) => {
    const c = await mountWith(provider, server);
    expect(c.blocked.value).toBe(why);
    await c.test();
    expect(adminApi.startSsoTest).not.toHaveBeenCalled();
  });

  it("won't test while a change is unsaved", async () => {
    const c = await mountWith({ enabled: false });
    c.clientId.value = "other";
    expect(c.blocked.value).toBe("Save or discard your changes first.");
    c.discardConnection();
    expect(c.blocked.value).toBeNull();
  });
});

describe("saving changes", () => {
  it("sends only what changed under Who can sign in", async () => {
    const c = await mountWith();
    c.domains.value = "acme.com, acme.dev";
    await c.saveAccess();
    expect(sent()).toEqual({ allowedDomains: ["acme.com", "acme.dev"] });
    expect(c.saved.value).toBe("access");
    expect(c.accessDirty.value).toBe(false);
  });

  it("keeps an edit in one card while the other saves", async () => {
    const c = await mountWith();
    c.clientId.value = "other";
    c.allowSignup.value = false;
    await c.saveAccess();
    expect(c.clientId.value).toBe("other");
    expect(c.connectionDirty.value).toBe(true);
  });

  it("saves the connection of a provider nobody uses without asking", async () => {
    const c = await mountWith({ enabled: false, linkedAccounts: 0 });
    c.clientSecret.value = " new-secret ";
    await c.saveConnection();
    expect(c.confirming.value).toBeNull();
    expect(sent()).toEqual({ clientSecret: "new-secret" });
    expect(c.clientSecret.value).toBe("");
  });

  it("asks before a change turns a live provider off", async () => {
    const c = await mountWith();
    c.clientSecret.value = "new-secret";
    await c.saveConnection();
    expect(c.confirming.value).toBe("connection");
    expect(c.disconnects.value).toBe(0);
    expect(adminApi.updateSsoProvider).not.toHaveBeenCalled();
    await c.confirm();
    expect(sent()).toEqual({ clientSecret: "new-secret" });
  });

  it("asks before a new issuer disconnects accounts, even when off", async () => {
    const c = await mountWith({ enabled: false });
    c.issuer.value = "https://id.acme.com/realms/other";
    await c.saveConnection();
    expect(c.confirming.value).toBe("connection");
    expect(c.disconnects.value).toBe(38);
  });

  it("shows a refused issuer on its field and closes the dialog", async () => {
    vi.mocked(adminApi.updateSsoProvider).mockRejectedValue(
      apiError(422, "SSO_DISCOVERY_FAILED", "Nothing answers there."),
    );
    const c = await mountWith();
    c.issuer.value = "https://id.acme.com/nope";
    await c.saveConnection();
    await c.confirm();
    expect(c.confirming.value).toBeNull();
    expect(c.issuerError.value).toBe("Nothing answers there.");
    expect(c.issuer.value).toBe("https://id.acme.com/nope");
  });
});

describe("turning off and removing", () => {
  it("turns the provider off after a yes", async () => {
    const c = await mountWith();
    c.ask("disable");
    await c.confirm();
    expect(sent()).toEqual({ enabled: false });
    expect(c.state.value).toBe("off");
  });

  it("removes the provider and goes back to the list", async () => {
    const c = await mountWith();
    c.ask("remove");
    await c.confirm();
    expect(adminApi.deleteSsoProvider).toHaveBeenCalledWith("sso_acme");
    expect(push).toHaveBeenCalledWith({ name: "sso" });
  });

  it("keeps the dialog open and says why when removing fails", async () => {
    vi.mocked(adminApi.deleteSsoProvider).mockRejectedValue(
      apiError(500, "INTERNAL", "The database is away."),
    );
    const c = await mountWith();
    c.ask("remove");
    await c.confirm();
    expect(c.confirming.value).toBe("remove");
    expect(c.confirmError.value).toBe("The database is away.");
    expect(push).not.toHaveBeenCalled();
  });

  it("says so when another admin removed the provider meanwhile", async () => {
    const c = await mountWith();
    expect(c.missing.value).toBe(false);
    vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
      callbackUrl: CALLBACK_URL,
      canStoreSecrets: true,
      publicUrlSecure: true,
      providers: [],
    });
    vi.mocked(adminApi.startSsoTest).mockRejectedValue(
      apiError(404, "SSO_PROVIDER_NOT_FOUND", "No such provider."),
    );
    await c.test();
    await settle();
    expect(c.missing.value).toBe(true);
  });
});
