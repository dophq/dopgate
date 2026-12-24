import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminApi from "~/services/admin.api";
import { mountController, settle } from "~/tests/mount-controller";
import {
  apiError,
  CALLBACK_URL,
  signInAs,
  ssoPresets,
  ssoProviderFixture,
} from "~/tests/fixtures";
import { useSsoProviderNewController } from "./SsoProviderNew.controller";

const { push, replace, route } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  route: { query: {} as Record<string, string> },
}));
vi.mock("vue-router", () => ({
  useRouter: () => ({ push, replace }),
  useRoute: () => route,
}));
vi.mock("~/services/admin.api");

const TEST_URL = "https://auth.example.com/api/v1/auth/sso/go?ticket=t";
const PAGE = { name: "sso-provider", params: { id: "sso_acme" } };

let leave: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  leave = vi.spyOn(window.location, "assign").mockImplementation(() => {});
  vi.mocked(adminApi.fetchSsoPresets).mockResolvedValue(ssoPresets);
  vi.mocked(adminApi.fetchSsoProviders).mockResolvedValue({
    callbackUrl: CALLBACK_URL,
    canStoreSecrets: true,
    publicUrlSecure: true,
    providers: [],
  });
  vi.mocked(adminApi.createSsoProvider).mockResolvedValue(ssoProviderFixture());
  vi.mocked(adminApi.startSsoTest).mockResolvedValue({ url: TEST_URL });
});
afterEach(() => leave.mockRestore());

async function mountFor(preset: string) {
  route.query = { provider: preset };
  signInAs();
  const { controller } = mountController(useSsoProviderNewController);
  await settle();
  controller.draft.clientId = " dopgate ";
  controller.draft.clientSecret = "s3cret";
  return controller;
}

const sent = () => vi.mocked(adminApi.createSsoProvider).mock.calls[0]?.[0];

describe("useSsoProviderNewController", () => {
  it("sends the typed issuer and domains for Keycloak", async () => {
    const c = await mountFor("keycloak");
    c.draft.issuer = " https://id.acme.com/realms/main ";
    c.draft.domains = "@Acme.com, acme.dev";
    await c.save(false);
    expect(sent()).toEqual({
      preset: "keycloak",
      displayName: "Keycloak",
      issuer: "https://id.acme.com/realms/main",
      clientId: "dopgate",
      clientSecret: "s3cret",
      allowSignup: true,
      allowedDomains: ["acme.com", "acme.dev"],
    });
  });

  it("sends Google's own issuer without asking for it", async () => {
    const c = await mountFor("google");
    expect(c.asksIssuer.value).toBe(false);
    await c.save(false);
    expect(sent()?.issuer).toBe("https://accounts.google.com");
  });

  it("sends no issuer for GitHub", async () => {
    const c = await mountFor("github");
    await c.save(false);
    expect(sent()).not.toHaveProperty("issuer");
  });

  it("asks for what is missing instead of saving", async () => {
    const c = await mountFor("keycloak");
    c.draft.clientSecret = " ";
    await c.save(true);
    expect(adminApi.createSsoProvider).not.toHaveBeenCalled();
    expect(c.errors).toEqual({
      issuer: "Enter the issuer URL.",
      clientId: null,
      clientSecret: "Enter the client secret.",
    });
  });

  it("puts the provider page in the history before leaving for the test", async () => {
    const c = await mountFor("google");
    await c.save(true);
    expect(replace).toHaveBeenCalledWith(PAGE);
    expect(leave).toHaveBeenCalledWith(TEST_URL);
    expect(replace.mock.invocationCallOrder[0]).toBeLessThan(
      leave.mock.invocationCallOrder[0]!,
    );
  });

  it("still opens the saved provider when the test can't start", async () => {
    vi.mocked(adminApi.startSsoTest).mockRejectedValue(
      apiError(502, "SSO_DISCOVERY_FAILED", "The provider didn't answer."),
    );
    const c = await mountFor("google");
    await c.save(true);
    expect(leave).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith({
      ...PAGE,
      state: { testError: "The provider didn't answer." },
    });
    expect(c.formError.value).toBeNull();
  });

  it("shows a refused issuer on its field and stays on the form", async () => {
    vi.mocked(adminApi.createSsoProvider).mockRejectedValue(
      apiError(422, "SSO_DISCOVERY_FAILED", "Nothing answers there."),
    );
    const c = await mountFor("keycloak");
    c.draft.issuer = "https://id.acme.com/nope";
    await c.save(true);
    expect(c.errors.issuer).toBe("Nothing answers there.");
    expect(c.formError.value).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    expect(c.busy.value).toBeNull();
  });

  it("shows any other refusal above the buttons", async () => {
    vi.mocked(adminApi.createSsoProvider).mockRejectedValue(
      apiError(409, "SSO_PROVIDER_TAKEN", "Already added."),
    );
    const c = await mountFor("google");
    await c.save(false);
    expect(c.formError.value).toBe("Already added.");
  });
});
