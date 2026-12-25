import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import type { SsoProvider, SsoProviderList } from "~/services/types";
import { deferred, mountController, settle } from "~/tests/mount-controller";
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
  vi.mocked(adminApi.deleteSsoProvider).mockResolvedValue(null);
  vi.mocked(adminApi.updateSsoProvider).mockImplementation(
    async (_id, changes) => (stored = { ...stored, ...changes }),
  );
});
afterEach(() => {
  leave.mockRestore();
  window.history.replaceState(null, "");
});

async function mountPage(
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
  const mounted = mountController(useSsoProviderController);
  await settle();
  return mounted;
}

const mountWith = async (...args: Parameters<typeof mountPage>) =>
  (await mountPage(...args)).controller;

/** Another admin removes the provider: the next read doesn't have it. */
function removeElsewhere() {
  vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
    callbackUrl: CALLBACK_URL,
    canStoreSecrets: true,
    publicUrlSecure: true,
    providers: [],
  });
  return apiError(404, "SSO_PROVIDER_NOT_FOUND", "No such provider.");
}

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const sent = () => vi.mocked(adminApi.updateSsoProvider).mock.calls[0]?.[1];

describe("coming back from a test", () => {
  it("shows a passed test and drops it from the address", async () => {
    route.query = { tested: "1" };
    const c = await mountWith({ enabled: false, testedAt: minutesAgo(1) });
    expect(c.justTested.value).toBe(true);
    expect(replace).toHaveBeenCalledWith({
      name: "sso-provider",
      params: { id: "sso_acme" },
    });
  });

  it.each([
    ["never passed", null],
    ["passed long ago", minutesAgo(60)],
  ])("doesn't believe the address when the test %s", async (_, testedAt) => {
    route.query = { tested: "1" };
    const c = await mountWith({ enabled: false, testedAt });
    expect(c.justTested.value).toBe(false);
  });

  it("notices that the tester's own email is shut out", async () => {
    const c = await mountWith({ enabled: false, testedEmail: "ana@gmail.com" });
    expect(c.testerShutOut.value).toBe(true);
    expect(c.blocked.value).toBeNull();
  });

  it("explains a failed retest and keeps the provider on", async () => {
    route.query = { error: "failed" };
    const c = await mountWith();
    expect(c.failure.value?.title).toBe(
      "The sign-in at Keycloak didn't go through",
    );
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

  it("doesn't leave for the provider once the page is closed", async () => {
    const { promise, resolve } = deferred<{ url: string }>();
    vi.mocked(adminApi.startSsoTest).mockReturnValue(promise);
    const { controller, unmount } = await mountPage({ enabled: false });
    const testing = controller.test();
    unmount();
    resolve({ url: TEST_URL });
    await testing;
    expect(leave).not.toHaveBeenCalled();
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

  it("says why it stays off and shows what changed since the test", async () => {
    vi.mocked(adminApi.updateSsoProvider).mockImplementation(async () => {
      stored = { ...stored, testedAt: null };
      throw apiError(409, "SSO_NOT_TESTED", "Test it first.");
    });
    const c = await mountWith({ enabled: false });
    await c.turnOn();
    expect(c.error.value).toBe("Test it first.");
    expect(c.notice.value).toBeNull();
    expect(c.state.value).toBe("untested");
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

  it("shows a refused domain in the card and keeps what was typed", async () => {
    vi.mocked(adminApi.updateSsoProvider).mockRejectedValue(
      apiError(422, "SSO_PROVIDER_INVALID", '"acme" isn\'t a domain.'),
    );
    const c = await mountWith();
    c.domains.value = "acme";
    await c.saveAccess();
    expect(c.accessError.value).toBe('"acme" isn\'t a domain.');
    expect(c.domains.value).toBe("acme");
    expect(c.saved.value).toBeNull();
  });

  it("puts every field of Who can sign in back on Discard", async () => {
    const c = await mountWith();
    c.domains.value = "other.com";
    c.displayName.value = "Other";
    c.allowSignup.value = false;
    c.discardAccess();
    expect(c.domains.value).toBe("acme.com");
    expect(c.displayName.value).toBe("Acme SSO");
    expect(c.allowSignup.value).toBe(true);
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
    expect(c.confirmCopy.value.title).toBe("Save and turn Acme SSO off?");
    expect(adminApi.updateSsoProvider).not.toHaveBeenCalled();
    await c.confirm();
    expect(sent()).toEqual({ clientSecret: "new-secret" });
  });

  it("asks before a new issuer disconnects accounts, even when off", async () => {
    const c = await mountWith({ enabled: false });
    c.issuer.value = "https://id.acme.com/realms/other";
    await c.saveConnection();
    expect(c.confirming.value).toBe("connection");
    expect(c.confirmCopy.value).toMatchObject({
      title: "Save the new issuer?",
      description:
        "This disconnects its 38 linked accounts. The accounts stay.",
    });
  });

  it("doesn't count a slash at the end as a new issuer", async () => {
    const c = await mountWith();
    c.issuer.value = "https://id.acme.com/realms/main/";
    expect(c.connectionDirty.value).toBe(false);
  });

  it("shows a badly formed issuer on its field without asking", async () => {
    const c = await mountWith();
    c.issuer.value = "id.acme.com";
    await c.saveConnection();
    expect(c.issuerError.value).toContain("Enter an https:// address");
    expect(c.confirming.value).toBeNull();
    expect(adminApi.updateSsoProvider).not.toHaveBeenCalled();
  });

  it("shows a taken client ID above the buttons", async () => {
    vi.mocked(adminApi.updateSsoProvider).mockRejectedValue(
      apiError(409, "SSO_PROVIDER_TAKEN", "Another provider uses these."),
    );
    const c = await mountWith({ enabled: false, linkedAccounts: 0 });
    c.clientId.value = "other";
    await c.saveConnection();
    expect(c.connectionError.value).toBe("Another provider uses these.");
    expect(c.issuerError.value).toBeNull();
  });

  it.each(["SSO_DISCOVERY_FAILED", "SSO_ISSUER_INVALID"])(
    "shows a refused issuer on its field and closes the dialog after %s",
    async (code) => {
      vi.mocked(adminApi.updateSsoProvider).mockRejectedValue(
        apiError(422, code, "Nothing answers there."),
      );
      const c = await mountWith();
      c.issuer.value = "https://id.acme.com/nope";
      await c.saveConnection();
      await c.confirm();
      expect(c.confirming.value).toBeNull();
      expect(c.issuerError.value).toBe("Nothing answers there.");
      expect(c.issuer.value).toBe("https://id.acme.com/nope");
    },
  );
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

  it("takes a removed provider off the list even when reading it again fails", async () => {
    const c = await mountWith();
    c.ask("remove");
    vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(new TypeError());
    await c.confirm();
    expect(c.list.value?.providers).toEqual([]);
  });

  it("leaves an admin alone who left before the removal was done", async () => {
    const { promise, resolve } = deferred<null>();
    vi.mocked(adminApi.deleteSsoProvider).mockReturnValue(promise);
    const { controller, unmount } = await mountPage();
    controller.ask("remove");
    const removing = controller.confirm();
    unmount();
    resolve(null);
    await removing;
    expect(push).not.toHaveBeenCalled();
  });

  it("doesn't go on showing a provider the server no longer has", async () => {
    const c = await mountWith();
    c.ask("remove");
    vi.mocked(adminApi.deleteSsoProvider).mockRejectedValue(removeElsewhere());
    vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(new TypeError());
    await c.confirm();
    expect(c.provider.value).toBeNull();
    expect(c.loadError.value).toBe("Couldn't load this provider.");
  });

  it("keeps the dialog open and says why when removing fails", async () => {
    vi.mocked(adminApi.deleteSsoProvider).mockRejectedValue(
      apiError(500, "INTERNAL_ERROR", "The database is away."),
    );
    const c = await mountWith();
    c.ask("remove");
    await c.confirm();
    expect(c.confirming.value).toBe("remove");
    expect(c.confirmError.value).toBe("That didn't work. Try again.");
    expect(push).not.toHaveBeenCalled();
  });

  it("closes the dialog, wording unchanged, when the provider is already gone", async () => {
    const c = await mountWith();
    c.ask("remove");
    vi.mocked(adminApi.deleteSsoProvider).mockRejectedValue(removeElsewhere());
    await c.confirm();
    expect(c.confirming.value).toBeNull();
    expect(c.confirmCopy.value.title).toBe("Remove Acme SSO?");
    expect(c.missing.value).toBe(true);
  });

  it("says so when another admin removed the provider meanwhile", async () => {
    const c = await mountWith();
    expect(c.missing.value).toBe(false);
    vi.mocked(adminApi.startSsoTest).mockRejectedValue(removeElsewhere());
    await c.test();
    await settle();
    expect(c.missing.value).toBe(true);
  });
});

it("keeps the page when reading the provider again fails", async () => {
  const c = await mountWith();
  c.displayName.value = "Acme staff";
  vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(new TypeError());
  await c.reload();
  expect(c.loadError.value).toBeNull();
  expect(c.provider.value?.id).toBe("sso_acme");
  expect(c.displayName.value).toBe("Acme staff");
});

it("doesn't call a provider gone because an old list lacks it", async () => {
  const c = await mountWith({ id: "sso_other" });
  expect(c.missing.value).toBe(true);
  vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(new TypeError());
  await c.reload();
  expect(c.missing.value).toBe(false);
  expect(c.loadError.value).toBe("Couldn't load this provider.");
});

it("says why nothing loads, and shows the provider after Try again", async () => {
  signInAs();
  vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(
    apiError(500, "INTERNAL_ERROR", "Internal error."),
  );
  const { controller: c } = mountController(useSsoProviderController);
  await settle();
  expect(c.loadError.value).toBe("Couldn't load this provider.");
  expect(c.missing.value).toBe(false);
  vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
    callbackUrl: CALLBACK_URL,
    canStoreSecrets: true,
    publicUrlSecure: true,
    providers: [ssoProviderFixture()],
  });
  await c.reload();
  expect(c.loadError.value).toBeNull();
  expect(c.provider.value?.id).toBe("sso_acme");
});
