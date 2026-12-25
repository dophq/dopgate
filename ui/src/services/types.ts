/** Shapes from the Dopgate v1 API. Timestamps are RFC 3339 strings. */

/** An admin's role. Your app's users have none. */
export type Role = "root" | "admin";
export type UserStatus = "active" | "disabled";
export type Metadata = Record<string, unknown>;

export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string | null;
  avatarUrl: string | null;
  status: UserStatus;
  publicMetadata: Metadata;
  userMetadata: Metadata;
  hasPassword: boolean;
  lastSignInAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser extends User {
  privateMetadata: Metadata;
  lockedUntil: string | null;
}

/** Root or an admin: the people who sign in to this console. */
export interface Admin {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: Role;
  status: UserStatus;
  hasPassword: boolean;
  lockedUntil: string | null;
  lastSignInAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a console sign-in or refresh returns. */
export interface ConsoleTokens {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshToken: string | null;
  admin: Admin;
}

/** A user's personal token as lists show it. The token itself is never shown again. */
export interface PersonalToken {
  id: string;
  name: string;
  lastFour: string;
  expiresAt: string | null;
  expired: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

/** A flat capability value: what an agent's access token carries. */
export type CapabilityValue = string | number | boolean | string[];

export interface AgentOwner {
  id: string;
  kind: "admin" | "user";
  email: string;
}

/** An account for a bot, owned by an admin or a user. */
export interface Agent {
  id: string;
  name: string;
  description: string | null;
  owner: AgentOwner;
  capabilities: Record<string, CapabilityValue>;
  status: UserStatus;
  lastFour: string;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** An agent with its new token, which is shown this once. */
export interface AgentWithToken {
  token: string;
  agent: Agent;
}

export interface Session {
  id: string;
  method: "password" | "otp" | "sso";
  /** The button label of an `sso` session's provider while it exists. */
  provider: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

/** `github` providers have a fixed issuer, so nobody types one. */
export type SsoProtocol = "oidc" | "github";

/** A provider to pick from, such as Google or Keycloak. */
export interface SsoPreset {
  id: string;
  label: string;
  buttonLabel: string;
  /** An example to show in the field. For Google and GitHub, the real one. */
  issuer: string;
  hint: string;
  protocol: SsoProtocol;
}

/** A single sign-on provider. The client secret is never returned. */
export interface SsoProvider {
  id: string;
  preset: string;
  protocol: SsoProtocol;
  displayName: string;
  issuer: string;
  clientId: string;
  enabled: boolean;
  /** Make an account for someone who signs in for the first time. */
  allowSignup: boolean;
  /** Empty lets in any email. */
  allowedDomains: string[];
  /** When a test sign-in last passed. A failed one leaves it as it was. */
  testedAt: string | null;
  testedEmail: string | null;
  /** False when DOPGATE_SERVICE_KEY can't decrypt the saved secret. */
  secretReadable: boolean;
  linkedAccounts: number;
  createdAt: string;
  updatedAt: string;
}

/** A provider account that a user can sign in with. */
export interface SsoIdentity {
  id: string;
  provider: Pick<SsoProvider, "id" | "displayName" | "preset">;
  /** The email at the provider, which can differ from the account's. */
  email: string | null;
  linkedAt: string;
  lastSignInAt: string | null;
}

export interface SsoProviderList {
  callbackUrl: string;
  /** False until DOPGATE_SERVICE_KEY is set, which encrypts secrets. */
  canStoreSecrets: boolean;
  /** False while the public URL is plain HTTP and not this machine. */
  publicUrlSecure: boolean;
  providers: SsoProvider[];
}

export type CodePurpose = "login" | "email_change";

export interface Branding {
  appName: string;
  logoUrl: string | null;
}

export interface AuthMethods {
  signupEnabled: boolean;
  password: boolean;
  emailOtp: boolean;
  branding: Branding;
}

/** The answer to a code request, the same whether or not a code went out. */
export interface CodeSent {
  /** Seconds before the email can be sent another code. 0 means right away. */
  retryAfter: number;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SigningKey {
  id: string;
  algorithm: string;
  status: "active" | "retiring" | "retired";
  createdAt: string;
  rotatedAt: string | null;
  retiredAt: string | null;
}

export interface SignupSettings {
  enabled: boolean;
  requireEmailVerification: boolean;
  passwordlessSignup: boolean;
}

export interface PasswordSettings {
  minLength: number;
  /** Refuse a new password that is known from a data breach. */
  rejectLeaked: boolean;
}

export interface TokenSettings {
  accessTokenMinutes: number;
  refreshTokenIdleDays: number;
  sessionAbsoluteDays: number;
  refreshReuseSeconds: number;
}

export interface LimitSettings {
  codeMinutes: number;
  codeMaxAttempts: number;
  codeResendSeconds: number;
  codesPerHour: number;
  lockoutAttempts: number;
  lockoutMinutes: number;
  ipRequestsPerMinute: number;
}

/** What your app's users may make for themselves. Off by default. */
export interface SelfServiceSettings {
  agents: boolean;
  maxAgentsPerUser: number;
  personalTokens: boolean;
  maxPersonalTokensPerUser: number;
}

export type SmtpSecurity = "starttls" | "tls" | "none";

export interface SmtpSettings {
  host: string | null;
  port: number;
  username: string | null;
  passwordSet: boolean;
  security: SmtpSecurity;
  /** Defaults to no-reply@dopgate.com when nothing sets one. */
  fromEmail: string;
  fromName: string | null;
  /**
   * `server_config`: DOPGATE_SMTP_URL is set and wins, so it's read-only.
   * `database`: saved here. `log`: no host anywhere, mail goes to the log.
   */
  source: "server_config" | "database" | "log";
  /** False until DOPGATE_SERVICE_KEY is set, which encrypts the password. */
  canStorePassword: boolean;
}

/** SMTP as the API takes it. A left-out password keeps the saved one. */
export interface SmtpSettingsInput {
  host: string | null;
  port: number | null;
  security: SmtpSecurity;
  username: string | null;
  /** Empty string removes the saved password. */
  password?: string;
  fromEmail: string | null;
  fromName: string | null;
}

/** Where the SMTP test and template tests send their message. */
export interface TestEmailSettings {
  /** The saved address. Null sends test emails to root. */
  recipient: string | null;
  /** Read-only: root's email, used while `recipient` is null. */
  rootEmail: string | null;
}

export interface Settings {
  signup: SignupSettings;
  password: PasswordSettings;
  tokens: TokenSettings;
  limits: LimitSettings;
  selfService: SelfServiceSettings;
  smtp: SmtpSettings;
  branding: Branding;
  testEmail: TestEmailSettings;
}

/** The parts of the settings an admin can change, as the API takes them. */
export type EditableSettings = Omit<Settings, "smtp" | "testEmail"> & {
  smtp: SmtpSettingsInput;
  testEmail: { recipient: string | null };
};

export type TemplateName =
  | "verify_email"
  | "login_code"
  | "password_reset"
  | "email_change"
  | "email_changed"
  | "password_changed";

export interface TemplateSummary {
  name: TemplateName;
  description: string;
  customized: boolean;
  subject: string;
  updatedAt: string | null;
}

export interface TemplateContent {
  subject: string;
  html: string;
  text: string;
}

export interface Template extends TemplateContent {
  name: TemplateName;
  description: string;
  customized: boolean;
  variables: string[];
  updatedAt: string | null;
  defaults: TemplateContent;
}

export interface AuditEvent {
  id: string;
  actorType: string;
  actorId: string | null;
  actorLabel: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  metadata: Metadata;
  createdAt: string;
  seq: number | null;
  prevHash: string | null;
  recordHash: string | null;
}

export interface AuditVerification {
  ok: boolean;
  records: number;
  headSeq: number | null;
  headHash: string | null;
  legacy: number;
  unsequenced: number;
  prunedSeq: number | null;
  broken: { seq: number; id: string; reason: string } | null;
  anchor: {
    seq: number;
    status: "matched" | "mismatch" | "missing" | "pruned";
  } | null;
}

/** Everything on the dashboard apart from sign-ins. */
export interface Overview {
  users: {
    total: number;
    /** Created in the last 7 days, and so are `unverifiedNew`. */
    new: number;
    /** With a session used in the last 7 days. */
    active: number;
    unverified: number;
    unverifiedNew: number;
  };
  agents: {
    total: number;
    /** In the last 7 days. */
    used: number;
    idle: IdleAgent[];
  };
  /** At most three of each kind. */
  attention: Attention[];
  attentionTotals: AttentionTotals;
  changes: Change[];
  server: ServerDetails;
  setup: SetupProgress;
}

/** How far back a sign-ins read goes. */
export type SignInRange = "7d" | "30d" | "3m" | "6m" | "12m";

/** What one bar covers. Weeks start on Monday. */
export type BarUnit = "day" | "week" | "month";

/** The sign-ins of one day, week or month. */
export interface SignInBar {
  /** The day it starts on, as `YYYY-MM-DD` in the zone that was asked for. */
  start: string;
  signedIn: number;
  failed: number;
}

/** Successful sign-ins with one method, or with one provider. */
export interface SignInMethodCount {
  method: Session["method"];
  /** Null when the method isn't single sign-on, or the provider is gone. */
  provider: { id: string; name: string; preset: string } | null;
  count: number;
}

/** Why sign-ins failed, by the server's code for it. */
export interface SignInReasonCount {
  reason: string;
  count: number;
}

/** Sign-ins in one hour of the week, added up over the range. */
export interface SignInHour {
  /** From 1 for Monday to 7 for Sunday. */
  weekday: number;
  /** From 0 to 23. */
  hour: number;
  signedIn: number;
  failed: number;
}

export interface SignIns {
  unit: BarUnit;
  bars: SignInBar[];
  signedIn: number;
  failed: number;
  /** The same length of time before. Null when the records don't cover it. */
  previous: { signedIn: number; failed: number } | null;
  /** When the oldest audit record is from. */
  recordsFrom: string | null;
  /** Most used first. */
  methods: SignInMethodCount[];
  /** Most common first. */
  reasons: SignInReasonCount[];
  /** Hours in which nothing happened are left out. */
  hours: SignInHour[];
}

export interface IdleAgent {
  id: string;
  name: string;
  /** Null for an agent that was never used. */
  lastUsedAt: string | null;
}

/** How many there are of the kinds the overview lists three of. */
export interface AttentionTotals {
  addressFailures: number;
  adminLocked: number;
  agentTokenRejected: number;
  providerOff: number;
}

/** One thing that needs an admin's attention, told apart by `kind`. */
export type Attention =
  | {
      kind: "email_off";
      /** Set when its saved password can't be read. */
      emailServer: string | null;
    }
  | {
      kind: "address_failures";
      address: string;
      count: number;
      accounts: number;
      /** How many of those accounts are root or admins. */
      admins: number;
      /** How many of those accounts are locked now. */
      locked: number;
    }
  | {
      kind: "refresh_reused";
      count: number;
      /** Whose session the last one was. Null when the account is gone. */
      email: string | null;
      lastAt: string;
    }
  | {
      kind: "admin_locked";
      email: string;
      /** How many wrong passwords in a row lock an account. */
      attempts: number;
      unlocksAt: string;
    }
  | {
      kind: "accounts_locked";
      count: number;
      /** Up to two of them. */
      emails: string[];
      lastUnlocksAt: string;
    }
  | { kind: "agent_token_rejected"; count: number; lastFour: string }
  | { kind: "provider_off"; id: string; name: string };

export interface Change {
  id: string;
  action: string;
  /** An admin's email, or `service`, `setup` or `cli`. */
  actor: string | null;
  /** Null when nothing names it, such as an account deleted since. */
  subject: string | null;
  /** The sections a `settings.updated` change touched. */
  sections: string[] | null;
  createdAt: string;
}

export interface ServerDetails {
  version: string;
  /** Null while email only goes to the server log. */
  emailServer: string | null;
  signupOpen: boolean;
  signingKeyCreatedAt: string | null;
  admins: number;
}

export interface SetupProgress {
  rootEmail: string | null;
  /** An email server is set and its password can be read. */
  emailReady: boolean;
  appNamed: boolean;
  firstSignIn: boolean;
  hasAgent: boolean;
}
