import { ApiError } from "~/services/api";
import type {
  Admin,
  AdminUser,
  ConsoleTokens,
  Overview,
  Session,
  SignIns,
  SsoPreset,
  SsoProvider,
} from "~/services/types";
import { useAuthStore } from "~/stores/auth.store";

/** A user of the app, as the admin API returns it. */
export function userFixture(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: "usr_maya",
    email: "maya@example.com",
    emailVerified: true,
    displayName: "Maya",
    avatarUrl: null,
    status: "active",
    publicMetadata: {},
    userMetadata: {},
    privateMetadata: {},
    hasPassword: true,
    lastSignInAt: null,
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-01T10:00:00Z",
    lockedUntil: null,
    ...overrides,
  };
}

/** Root or an admin, as the console sees them. */
export function adminFixture(overrides: Partial<Admin> = {}): Admin {
  return {
    id: "adm_ada",
    email: "admin@example.com",
    displayName: "Ada",
    avatarUrl: null,
    role: "admin",
    status: "active",
    hasPassword: true,
    lockedUntil: null,
    lastSignInAt: null,
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-01T10:00:00Z",
    ...overrides,
  };
}

export const root = adminFixture({
  id: "adm_root",
  email: "root@example.com",
  displayName: null,
  role: "root",
});
export const admin = adminFixture();
/** A user of the app. */
export const maya = userFixture();

export function tokensFor(signedIn: Admin): ConsoleTokens {
  return {
    accessToken: `token-${signedIn.id}`,
    tokenType: "Bearer",
    expiresIn: 900,
    refreshToken: null,
    admin: signedIn,
  };
}

/** Signs the test in as `signedIn` without calling the server. */
export function signInAs(signedIn: Admin = root): void {
  const auth = useAuthStore();
  auth.initialized = true;
  auth.adopt(tokensFor(signedIn));
}

export function sessionFixture(overrides: Partial<Session> = {}): Session {
  return {
    id: "ses_1",
    method: "password",
    provider: null,
    ipAddress: "203.0.113.7",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    createdAt: "2026-11-01T10:00:00Z",
    lastUsedAt: "2026-11-09T10:00:00Z",
    current: false,
    ...overrides,
  };
}

/** A tested provider that is on, made from the Keycloak preset. */
export function ssoProviderFixture(
  overrides: Partial<SsoProvider> = {},
): SsoProvider {
  return {
    id: "sso_acme",
    preset: "keycloak",
    protocol: "oidc",
    displayName: "Acme SSO",
    issuer: "https://id.acme.com/realms/main",
    clientId: "dopgate",
    enabled: true,
    allowSignup: true,
    allowedDomains: ["acme.com"],
    testedAt: "2026-12-02T10:00:00Z",
    testedEmail: "ana@acme.com",
    secretReadable: true,
    linkedAccounts: 38,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-02T10:00:00Z",
    ...overrides,
  };
}

/** The dashboard of a server that is in use, with nothing wrong. */
export function overviewFixture(overrides: Partial<Overview> = {}): Overview {
  return {
    users: {
      total: 2481,
      new: 64,
      active: 1132,
      unverified: 87,
      unverifiedNew: 9,
    },
    agents: { total: 38, used: 31, idle: [] },
    attention: [],
    attentionTotals: {
      addressFailures: 0,
      adminLocked: 0,
      agentTokenRejected: 0,
      providerOff: 0,
    },
    changes: [],
    server: {
      version: "0.1.2",
      emailServer: "smtp.acme.dev",
      signupOpen: true,
      signingKeyCreatedAt: "2026-11-12T10:00:00Z",
      admins: 3,
    },
    setup: {
      rootEmail: "root@example.com",
      emailReady: true,
      appNamed: true,
      firstSignIn: true,
      hasAgent: true,
    },
    ...overrides,
  };
}

/** A week of sign-ins up to Thursday, December 24, with one bad Wednesday. */
export function signInsFixture(overrides: Partial<SignIns> = {}): SignIns {
  return {
    unit: "day",
    bars: [
      { start: "2026-12-18", signedIn: 512, failed: 12 },
      { start: "2026-12-19", signedIn: 298, failed: 5 },
      { start: "2026-12-20", signedIn: 274, failed: 8 },
      { start: "2026-12-21", signedIn: 548, failed: 15 },
      { start: "2026-12-22", signedIn: 572, failed: 11 },
      { start: "2026-12-23", signedIn: 604, failed: 71 },
      { start: "2026-12-24", signedIn: 230, failed: 20 },
    ],
    signedIn: 3038,
    failed: 142,
    previous: { signedIn: 2914, failed: 61 },
    recordsFrom: "2026-01-05T10:00:00Z",
    methods: [
      { method: "password", provider: null, count: 1702 },
      { method: "otp", provider: null, count: 841 },
    ],
    reasons: [
      { reason: "password", count: 100 },
      { reason: "locked", count: 42 },
    ],
    hours: [
      { weekday: 3, hour: 3, signedIn: 0, failed: 64 },
      { weekday: 3, hour: 10, signedIn: 90, failed: 4 },
    ],
    ...overrides,
  };
}

export const CALLBACK_URL = "https://auth.example.com/api/v1/auth/sso/callback";

export const ssoPresets: SsoPreset[] = [
  {
    id: "google",
    label: "Google",
    buttonLabel: "Google",
    issuer: "https://accounts.google.com",
    hint: "Create a web client.",
    protocol: "oidc",
  },
  {
    id: "github",
    label: "GitHub",
    buttonLabel: "GitHub",
    issuer: "https://github.com",
    hint: "Create an OAuth app.",
    protocol: "github",
  },
  {
    id: "keycloak",
    label: "Keycloak",
    buttonLabel: "Keycloak",
    issuer: "https://id.example.com/realms/<realm>",
    hint: "Create a client.",
    protocol: "oidc",
  },
];

export function apiError(
  status: number,
  code: string,
  message = "Something went wrong.",
  retryAfter: number | null = null,
): ApiError {
  return new ApiError(status, { [code]: message }, retryAfter);
}
