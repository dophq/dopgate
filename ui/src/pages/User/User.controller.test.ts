import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import type {
  AdminUser,
  SsoIdentity,
  SsoProvider,
  SsoProviderList,
} from "~/services/types";
import { deferred, mountController, settle } from "~/tests/mount-controller";
import {
  admin,
  apiError,
  CALLBACK_URL,
  maya,
  overviewFixture,
  root,
  sessionFixture,
  signInAs,
  ssoProviderFixture,
  userFixture,
} from "~/tests/fixtures";
import { useDashboardController } from "~/pages/Dashboard/Dashboard.controller";
import { useUserController } from "./User.controller";

const { push, route } = vi.hoisted(() => ({
  push: vi.fn(),
  route: { params: { id: "usr_maya" } as Record<string, string> },
}));
vi.mock("vue-router", () => ({
  useRouter: () => ({ push }),
  useRoute: () => route,
}));
vi.mock("~/services/admin.api");

const google: SsoIdentity = {
  id: "idn_google",
  provider: { id: "sso_google", displayName: "Google", preset: "google" },
  email: "maya@gmail.com",
  linkedAt: "2026-11-02T10:00:00Z",
  lastSignInAt: null,
};
const github: SsoIdentity = {
  ...google,
  id: "idn_github",
  provider: { id: "sso_github", displayName: "GitHub", preset: "github" },
};

/** What the server has set up: Google and GitHub, on unless told. */
function providersAre(off: string[] = []) {
  vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
    callbackUrl: CALLBACK_URL,
    canStoreSecrets: true,
    publicUrlSecure: true,
    providers: ["sso_google", "sso_github"].map((id) =>
      ssoProviderFixture({
        id,
        enabled: !off.includes(id),
        allowedDomains: [],
      }),
    ),
  });
}

let shown: AdminUser;

beforeEach(() => {
  vi.clearAllMocks();
  shown = maya;
  route.params = { id: maya.id };
  vi.mocked(adminApi.fetchUser).mockImplementation(async () => shown);
  vi.mocked(adminApi.fetchUserSessions).mockResolvedValue([sessionFixture()]);
  vi.mocked(adminApi.fetchUserIdentities).mockResolvedValue([google, github]);
  vi.mocked(adminApi.deleteUserIdentity).mockResolvedValue(null);
  providersAre();
  vi.mocked(adminApi.listAuditEvents).mockResolvedValue({
    items: [],
    nextCursor: null,
  });
});

async function mountPage(viewer = root, target: AdminUser = maya) {
  shown = target;
  route.params = { id: target.id };
  signInAs(viewer);
  const mounted = mountController(useUserController);
  await settle();
  return mounted;
}

const mountAs = async (...args: Parameters<typeof mountPage>) =>
  (await mountPage(...args)).controller;

describe("useUserController", () => {
  it("loads the user, sessions and metadata drafts", async () => {
    const c = await mountAs(
      root,
      userFixture({
        publicMetadata: { plan: "pro" },
        userMetadata: { theme: "dark" },
      }),
    );
    expect(c.user.value?.email).toBe(maya.email);
    expect(c.sessions.value).toHaveLength(1);
    expect(c.displayName.value).toBe("Maya");
    expect(JSON.parse(c.publicMetadata.value)).toEqual({ plan: "pro" });
    expect(JSON.parse(c.userMetadata.value)).toEqual({ theme: "dark" });
    expect(c.metadataDirty.value).toBe(false);
  });

  it("lists the facts beside the cards", async () => {
    const c = await mountAs(root, userFixture({ hasPassword: false }));
    expect(c.facts.value.map((fact) => fact.label)).toEqual([
      "User ID",
      "Created",
      "Last sign-in",
      "Signs in with",
    ]);
    expect(c.facts.value[0]).toMatchObject({
      value: maya.id,
      mono: true,
      copy: true,
    });
    expect(c.facts.value[2]?.value).toBe("Never");
    expect(c.facts.value[3]?.value).toBe("Email code, Google, or GitHub");
  });

  it("leaves a turned-off provider out of the ways to sign in", async () => {
    providersAre(["sso_google"]);
    const c = await mountAs(root, userFixture({ hasPassword: false }));
    expect(c.facts.value[3]?.value).toBe("Email code or GitHub");
    expect(c.isOff(google)).toBe(true);
    expect(c.isOff(github)).toBe(false);
  });

  it("doesn't pass off the known ways as all of them", async () => {
    vi.mocked(adminApi.fetchUserIdentities).mockRejectedValue(
      apiError(500, "INTERNAL_ERROR", "Internal error."),
    );
    const c = await mountAs(root, userFixture({ hasPassword: false }));
    expect(c.identitiesError.value).toBe("Couldn't load connected providers.");
    expect(c.facts.value[3]?.value).toBe(
      "Email code (couldn't load providers)",
    );
  });

  it("doesn't list a provider that may be off", async () => {
    vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(
      apiError(500, "INTERNAL_ERROR", "Internal error."),
    );
    const c = await mountAs(root, userFixture({ hasPassword: false }));
    expect(c.facts.value[3]?.value).toBe(
      "Email code (couldn't load providers)",
    );
  });

  it("waits for the links and the providers before it lists the ways", async () => {
    const links = deferred<SsoIdentity[]>();
    const providers = deferred<SsoProviderList>();
    const all = await adminApi.fetchSsoProviders();
    vi.mocked(adminApi.fetchUserIdentities).mockReturnValue(links.promise);
    vi.mocked(adminApi.fetchSsoProviders).mockReturnValue(providers.promise);
    const c = await mountAs(root, userFixture({ hasPassword: false }));
    const ways = () => c.facts.value[3]?.value;
    expect(ways()).toBe("Loading…");
    links.resolve([google]);
    await settle();
    expect(ways()).toBe("Loading…");
    providers.resolve(all);
    await settle();
    expect(ways()).toBe("Email code or Google");
  });

  it("lets every admin manage every user", async () => {
    expect((await mountAs(root, maya)).canManage.value).toBe(true);
    const c = await mountAs(admin, maya);
    expect(c.canManage.value).toBe(true);
    expect(c.canDisableOrDelete.value).toBe(true);
  });

  it("saves the display name", async () => {
    vi.mocked(adminApi.updateUser).mockResolvedValue({
      ...maya,
      displayName: "Maya B",
    });
    const c = await mountAs();
    c.displayName.value = " Maya B ";
    expect(c.profileDirty.value).toBe(true);
    await c.saveProfile();
    expect(adminApi.updateUser).toHaveBeenCalledWith(maya.id, {
      displayName: "Maya B",
    });
    expect(c.user.value?.displayName).toBe("Maya B");
    expect(c.saved.value).toBe("profile");
    expect(c.notice.value).toBeNull();

    // Emptying the field clears the name: the server only clears on "".
    vi.mocked(adminApi.updateUser).mockResolvedValue({
      ...maya,
      displayName: null,
    });
    c.displayName.value = "";
    await c.saveProfile();
    expect(adminApi.updateUser).toHaveBeenLastCalledWith(maya.id, {
      displayName: "",
    });
    expect(c.user.value?.displayName).toBeNull();
  });

  describe("metadata", () => {
    it("won't save JSON that doesn't parse or isn't an object", async () => {
      const c = await mountAs();
      c.publicMetadata.value = "{ nope";
      expect(c.metadataError.value).toBe("Fix the public metadata first.");
      c.publicMetadata.value = "[1, 2]";
      expect(c.metadataError.value).toBe("Fix the public metadata first.");
      expect(await c.saveMetadata()).toBe(false);
      expect(adminApi.updateUser).not.toHaveBeenCalled();
    });

    it("won't save public metadata over 1 KB", async () => {
      const c = await mountAs();
      // {"note":"..."} is 11 bytes of JSON around the text.
      c.publicMetadata.value = JSON.stringify({ note: "x".repeat(1013) });
      expect(c.metadataError.value).toBeNull();
      c.publicMetadata.value = JSON.stringify({ note: "x".repeat(1014) });
      expect(c.metadataError.value).toBe(
        "Public metadata is over 1 KB. Shorten it first.",
      );
      expect(await c.saveMetadata()).toBe(false);
      expect(adminApi.updateUser).not.toHaveBeenCalled();
      // Private metadata keeps the larger limit.
      c.publicMetadata.value = "{}";
      c.privateMetadata.value = JSON.stringify({ note: "x".repeat(2048) });
      expect(c.metadataError.value).toBeNull();
    });

    it("saves both objects and keeps the server's copy", async () => {
      const saved = {
        ...maya,
        publicMetadata: { plan: "pro" },
        privateMetadata: { crm: 7 },
      };
      vi.mocked(adminApi.updateUser).mockResolvedValue(saved);
      const c = await mountAs();
      c.publicMetadata.value = '{"plan":"pro"}';
      c.privateMetadata.value = '{"crm":7}';
      await c.saveMetadata();
      expect(adminApi.updateUser).toHaveBeenCalledWith(maya.id, {
        publicMetadata: { plan: "pro" },
        privateMetadata: { crm: 7 },
      });
      expect(c.metadataDirty.value).toBe(false);
      expect(c.saved.value).toBe("metadata");
    });

    it("discards edits back to the saved copy", async () => {
      const c = await mountAs();
      c.publicMetadata.value = '{"plan":"pro"}';
      c.displayName.value = "Someone else";
      expect(c.metadataDirty.value).toBe(true);
      c.discardMetadata();
      c.discardProfile();
      expect(c.metadataDirty.value).toBe(false);
      expect(c.profileDirty.value).toBe(false);
    });
  });

  it("turns an account off after confirming", async () => {
    vi.mocked(adminApi.disableUser).mockResolvedValue({
      ...maya,
      status: "disabled",
    });
    const c = await mountAs();
    c.ask("disable");
    await c.confirm();
    expect(adminApi.disableUser).toHaveBeenCalledWith(maya.id);
    expect(c.user.value?.status).toBe("disabled");
    expect(c.confirming.value).toBeNull();
  });

  it("turns it back on", async () => {
    vi.mocked(adminApi.enableUser).mockResolvedValue(maya);
    const c = await mountAs(root, { ...maya, status: "disabled" });
    await c.enable();
    expect(c.user.value?.status).toBe("active");
  });

  it("sends a password reset code", async () => {
    vi.mocked(adminApi.sendPasswordReset).mockResolvedValue(null);
    const c = await mountAs();
    await c.sendReset();
    expect(c.notice.value).toBe(`Sent a password reset code to ${maya.email}.`);
  });

  it("lists a user's personal tokens and agents, and revokes a token", async () => {
    const token = {
      id: "pat_ci",
      name: "ci",
      lastFour: "9c01",
      expiresAt: null,
      expired: false,
      lastUsedAt: null,
      createdAt: "2026-11-01T10:00:00Z",
    };
    vi.mocked(adminApi.listUserTokens).mockResolvedValue({ items: [token] });
    vi.mocked(adminApi.listAgents).mockResolvedValue({
      items: [],
      nextCursor: null,
    });
    vi.mocked(adminApi.revokeUserToken).mockResolvedValue(null);
    const c = await mountAs();
    expect(c.tokens.value).toEqual([token]);
    expect(adminApi.listAgents).toHaveBeenCalledWith(
      { search: "", status: null, owner: maya.id },
      null,
      expect.any(AbortSignal),
    );
    c.askRevoke(token);
    await c.revokeToken();
    expect(adminApi.revokeUserToken).toHaveBeenCalledWith(maya.id, "pat_ci");
    expect(c.tokenToRevoke.value).toBeNull();
    expect(c.notice.value).toMatch(/Revoked the personal token/);
  });

  it("signs the user out everywhere", async () => {
    vi.mocked(adminApi.revokeUserSessions).mockResolvedValue(null);
    const c = await mountAs();
    vi.mocked(adminApi.fetchUserSessions).mockResolvedValue([]);
    c.ask("sign-out-all");
    await c.confirm();
    expect(adminApi.revokeUserSessions).toHaveBeenCalledWith(maya.id);
    expect(c.sessions.value).toEqual([]);
  });

  it.each<
    [string, (c: ReturnType<typeof useUserController>) => Promise<unknown>]
  >([
    ["sending a reset code", (c) => c.sendReset()],
    ["signing out a session", (c) => c.signOutSession("ses_1")],
    [
      "signing out everywhere",
      (c) => {
        c.ask("sign-out-all");
        return c.confirm();
      },
    ],
  ])("shows on the dashboard after %s", async (_, act) => {
    vi.mocked(adminApi.sendPasswordReset).mockResolvedValue(null);
    vi.mocked(adminApi.revokeUserSession).mockResolvedValue(null);
    vi.mocked(adminApi.revokeUserSessions).mockResolvedValue(null);
    vi.mocked(adminApi.fetchOverview).mockResolvedValue(overviewFixture());
    signInAs(root);
    const { controller } = mountController(() => ({
      user: useUserController(),
      dashboard: useDashboardController(),
    }));
    await settle();
    vi.mocked(adminApi.fetchOverview).mockResolvedValue(
      overviewFixture({ agents: { total: 39, used: 31, idle: [] } }),
    );
    await act(controller.user);
    expect(controller.dashboard.overview.value?.agents.total).toBe(39);
  });

  it("signs one session out without asking", async () => {
    vi.mocked(adminApi.revokeUserSession).mockResolvedValue(null);
    const c = await mountAs();
    vi.mocked(adminApi.fetchUserSessions).mockResolvedValue([]);
    await c.signOutSession("ses_1");
    expect(adminApi.revokeUserSession).toHaveBeenCalledWith(maya.id, "ses_1");
    expect(c.confirming.value).toBeNull();
    expect(c.sessions.value).toEqual([]);
    expect(c.endingSession.value).toBeNull();
  });

  it("keeps the session listed with a reason when signing it out fails", async () => {
    vi.mocked(adminApi.revokeUserSession).mockRejectedValue(
      apiError(404, "NOT_FOUND", "This user has no such session."),
    );
    const c = await mountAs();
    await c.signOutSession("ses_1");
    expect(c.sessionError.value).toBe("This user has no such session.");
    expect(c.sessions.value).toHaveLength(1);
  });

  it("deletes and goes back to the list", async () => {
    vi.mocked(adminApi.deleteUser).mockResolvedValue(null);
    const c = await mountAs();
    c.ask("delete");
    await c.confirm();
    expect(adminApi.deleteUser).toHaveBeenCalledWith(maya.id);
    expect(push).toHaveBeenCalledWith({ name: "users" });
  });

  it("leaves an admin alone who left before the delete was done", async () => {
    const { promise, resolve } = deferred<null>();
    vi.mocked(adminApi.deleteUser).mockReturnValue(promise);
    const { controller, unmount } = await mountPage();
    controller.ask("delete");
    const deleting = controller.confirm();
    unmount();
    resolve(null);
    await deleting;
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps the page and its drafts when reading the user again fails", async () => {
    const c = await mountAs();
    c.displayName.value = "Maya P";
    vi.mocked(adminApi.fetchUser).mockRejectedValue(new TypeError());
    await c.reload();
    expect(c.loadError.value).toBeNull();
    expect(c.displayName.value).toBe("Maya P");
  });

  it("says so when the user was deleted meanwhile", async () => {
    const c = await mountAs();
    vi.mocked(adminApi.fetchUser).mockRejectedValue(
      apiError(404, "NOT_FOUND", "No user has this ID."),
    );
    await c.reload();
    expect(c.loadError.value).toBe("No user has this ID.");
  });

  it("keeps the dialog open with the server's reason when it refuses", async () => {
    vi.mocked(adminApi.deleteUser).mockRejectedValue(
      apiError(403, "ROOT_PROTECTED", "Root can't be deleted."),
    );
    const c = await mountAs();
    c.ask("delete");
    await c.confirm();
    expect(c.confirming.value).toBe("delete");
    expect(c.confirmError.value).toBe("Root can't be deleted.");
  });

  it("asks before it disconnects one provider and keeps the other", async () => {
    const c = await mountAs();
    c.askDisconnect(google);
    expect(adminApi.deleteUserIdentity).not.toHaveBeenCalled();
    vi.mocked(adminApi.fetchUserIdentities).mockResolvedValue([github]);
    await c.disconnect();
    expect(adminApi.deleteUserIdentity).toHaveBeenCalledWith(
      maya.id,
      "idn_google",
    );
    expect(c.identities.value).toEqual([github]);
    expect(c.toDisconnect.value).toBeNull();
  });

  it.each([
    ["Maya@example.com", "Signing in with Google as Maya@example.com links it"],
    ["maya@gmail.com", "Signing in there won't open this account again"],
    [null, "may not open this account again"],
  ])("says what a link with the email %s means", async (email, warning) => {
    const c = await mountAs();
    c.askDisconnect({ ...google, email });
    expect(c.disconnectWarning.value).toContain(warning);
  });

  it.each<[string, Partial<SsoProvider>, string]>([
    [
      "is off",
      { enabled: false },
      "Once Google is on again, signing in with it",
    ],
    [
      "doesn't allow the email's domain",
      { allowedDomains: ["acme.dev"] },
      "maya@example.com isn't on an allowed domain for Google",
    ],
  ])(
    "says when signing in links it again if the provider %s",
    async (_, provider, warning) => {
      const { providers, ...server } = await adminApi.fetchSsoProviders();
      vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
        ...server,
        providers: [{ ...providers[0]!, ...provider }],
      });
      const c = await mountAs();
      c.askDisconnect({ ...google, email: maya.email });
      expect(c.disconnectWarning.value).toContain(warning);
    },
  );

  it("doesn't promise a new link while it can't tell if the provider is on", async () => {
    vi.mocked(adminApi.fetchSsoProviders).mockRejectedValue(new TypeError());
    const c = await mountAs();
    c.askDisconnect({ ...google, email: maya.email });
    expect(c.disconnectWarning.value).toContain("If Google is on, signing in");
  });

  it("sends one request for two clicks on Disconnect", async () => {
    const c = await mountAs();
    c.askDisconnect(google);
    await Promise.all([c.disconnect(), c.disconnect()]);
    expect(adminApi.deleteUserIdentity).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open and names the provider when it fails", async () => {
    vi.mocked(adminApi.deleteUserIdentity).mockRejectedValue(
      apiError(500, "INTERNAL_ERROR", "Internal error."),
    );
    const c = await mountAs();
    c.askDisconnect(google);
    await c.disconnect();
    expect(c.disconnectError.value).toBe("Couldn't disconnect Google.");
    expect(c.toDisconnect.value).toEqual(google);
    expect(c.disconnecting.value).toBe(false);
  });

  it("counts a link that is already gone as disconnected", async () => {
    vi.mocked(adminApi.deleteUserIdentity).mockRejectedValue(
      apiError(404, "SSO_IDENTITY_NOT_FOUND", "No such link."),
    );
    const c = await mountAs();
    c.askDisconnect(google);
    vi.mocked(adminApi.fetchUserIdentities).mockResolvedValue([github]);
    await c.disconnect();
    expect(c.identities.value).toEqual([github]);
    expect(c.toDisconnect.value).toBeNull();
    expect(c.disconnectError.value).toBeNull();
  });
});
