import { api } from "./api";
import type {
  Admin,
  AdminUser,
  Agent,
  AgentWithToken,
  CapabilityValue,
  PersonalToken,
  AuditEvent,
  AuditVerification,
  EditableSettings,
  Metadata,
  Overview,
  SignInRange,
  SignIns,
  Page,
  Session,
  Settings,
  SigningKey,
  SsoIdentity,
  SsoPreset,
  SsoProvider,
  SsoProviderList,
  Template,
  TemplateContent,
  TemplateName,
  TemplateSummary,
  UserStatus,
} from "./types";

/** Admin endpoints. Root-only calls say so. */

const userPath = (id: string) => `/admin/users/${encodeURIComponent(id)}`;
const templatePath = (name: TemplateName) =>
  `/admin/email-templates/${encodeURIComponent(name)}`;

// Dashboard

export function fetchOverview(signal?: AbortSignal): Promise<Overview> {
  return api("/admin/overview", { signal });
}

/** Sign-ins over a range. Days start at midnight in `timeZone`. */
export function fetchSignIns(
  range: SignInRange,
  timeZone: string,
  signal?: AbortSignal,
): Promise<SignIns> {
  const query = new URLSearchParams({ range, tz: timeZone });
  return api(`/admin/overview/sign-ins?${query}`, { signal });
}

// Users

export interface UserFilters {
  search: string;
  /** `locked` is any account locked out right now, turned off or not. */
  status: UserStatus | "locked" | null;
}

export const PAGE_SIZE = 50;

export function listUsers(
  filters: UserFilters,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page<AdminUser>> {
  const locked = filters.status === "locked";
  return api("/admin/users", {
    query: {
      search: filters.search.trim(),
      status: locked ? null : filters.status,
      locked: locked || null,
      cursor,
      limit: PAGE_SIZE,
    },
    signal,
  });
}

export interface NewUser {
  email: string;
  password?: string;
  displayName?: string;
  emailVerified?: boolean;
}

export function createUser(body: NewUser): Promise<AdminUser> {
  return api("/admin/users", { method: "POST", body });
}

export function fetchUser(
  id: string,
  signal?: AbortSignal,
): Promise<AdminUser> {
  return api(userPath(id), { signal });
}

export interface UserChanges {
  /** An empty string clears it. */
  displayName?: string;
  /** An empty string clears it. */
  avatarUrl?: string;
  emailVerified?: boolean;
  publicMetadata?: Metadata;
  privateMetadata?: Metadata;
}

export function updateUser(id: string, body: UserChanges): Promise<AdminUser> {
  return api(userPath(id), { method: "PATCH", body });
}

export function deleteUser(id: string): Promise<null> {
  return api(userPath(id), { method: "DELETE" });
}

export function disableUser(id: string): Promise<AdminUser> {
  return api(`${userPath(id)}/disable`, { method: "POST" });
}

export function enableUser(id: string): Promise<AdminUser> {
  return api(`${userPath(id)}/enable`, { method: "POST" });
}

/** Emails the user a password reset code. */
export function sendPasswordReset(id: string): Promise<null> {
  return api(`${userPath(id)}/password-reset`, { method: "POST" });
}

export function fetchUserSessions(
  id: string,
  signal?: AbortSignal,
): Promise<Session[]> {
  return api(`${userPath(id)}/sessions`, { signal });
}

/** The provider accounts a user can sign in with. */
export function fetchUserIdentities(
  id: string,
  signal?: AbortSignal,
): Promise<SsoIdentity[]> {
  return api(`${userPath(id)}/identities`, { signal });
}

/** Disconnects one. The account and its sessions stay. */
export function deleteUserIdentity(
  id: string,
  identityId: string,
): Promise<null> {
  return api(`${userPath(id)}/identities/${encodeURIComponent(identityId)}`, {
    method: "DELETE",
  });
}

export function revokeUserSessions(id: string): Promise<null> {
  return api(`${userPath(id)}/sessions`, { method: "DELETE" });
}

export function revokeUserSession(
  id: string,
  sessionId: string,
): Promise<null> {
  return api(`${userPath(id)}/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

// Admins. Everyone on the admin side can read the list; changes are
// root-only, and root itself can't be changed here.

const adminPath = (id: string) => `/admin/admins/${encodeURIComponent(id)}`;

export function listAdmins(signal?: AbortSignal): Promise<{ items: Admin[] }> {
  return api("/admin/admins", { signal });
}

export interface NewAdmin {
  email: string;
  password?: string;
  displayName?: string;
}

/** Root only. */
export function createAdmin(body: NewAdmin): Promise<Admin> {
  return api("/admin/admins", { method: "POST", body });
}

/** Root only. */
export function disableAdmin(id: string): Promise<Admin> {
  return api(`${adminPath(id)}/disable`, { method: "POST" });
}

/** Root only. */
export function enableAdmin(id: string): Promise<Admin> {
  return api(`${adminPath(id)}/enable`, { method: "POST" });
}

/** Root only. */
export function deleteAdmin(id: string): Promise<null> {
  return api(adminPath(id), { method: "DELETE" });
}

// Personal tokens. Admins list and revoke a user's tokens but never see one.

export function listUserTokens(
  userId: string,
  signal?: AbortSignal,
): Promise<{ items: PersonalToken[] }> {
  return api(`${userPath(userId)}/personal-tokens`, { signal });
}

export function revokeUserToken(
  userId: string,
  tokenId: string,
): Promise<null> {
  return api(
    `${userPath(userId)}/personal-tokens/${encodeURIComponent(tokenId)}`,
    { method: "DELETE" },
  );
}

// Agents. Any admin turns an agent off, on, or deletes it; only the owner
// edits it or regenerates its token.

const agentPath = (id: string) => `/admin/agents/${encodeURIComponent(id)}`;

export interface AgentFilters {
  search: string;
  status: "active" | "disabled" | null;
  /** An admin or user ID. */
  owner: string | null;
}

export function listAgents(
  filters: AgentFilters,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page<Agent>> {
  return api("/admin/agents", {
    query: {
      search: filters.search.trim(),
      status: filters.status,
      owner: filters.owner,
      cursor,
      limit: PAGE_SIZE,
    },
    signal,
  });
}

export interface AgentInput {
  name?: string;
  /** Empty string clears it. */
  description?: string;
  capabilities?: Record<string, CapabilityValue>;
}

/** The signed-in admin owns the new agent. */
export function createAgent(body: AgentInput): Promise<AgentWithToken> {
  return api("/admin/agents", { method: "POST", body });
}

export function fetchAgent(id: string, signal?: AbortSignal): Promise<Agent> {
  return api(agentPath(id), { signal });
}

/** Owner only. */
export function updateAgent(id: string, body: AgentInput): Promise<Agent> {
  return api(agentPath(id), { method: "PATCH", body });
}

/** Owner only. */
export function regenerateAgent(id: string): Promise<AgentWithToken> {
  return api(`${agentPath(id)}/regenerate`, { method: "POST" });
}

export function disableAgent(id: string): Promise<Agent> {
  return api(`${agentPath(id)}/disable`, { method: "POST" });
}

export function enableAgent(id: string): Promise<Agent> {
  return api(`${agentPath(id)}/enable`, { method: "POST" });
}

export function deleteAgent(id: string): Promise<null> {
  return api(agentPath(id), { method: "DELETE" });
}

// Single sign-on providers

const ssoProviderPath = (id: string) =>
  `/admin/sso/providers/${encodeURIComponent(id)}`;

export function fetchSsoPresets(signal?: AbortSignal): Promise<SsoPreset[]> {
  return api("/admin/sso/presets", { signal });
}

export function fetchSsoProviders(
  signal?: AbortSignal,
): Promise<SsoProviderList> {
  return api("/admin/sso/providers", { signal });
}

export interface NewSsoProvider {
  preset: string;
  displayName: string;
  /** Left out for GitHub. */
  issuer?: string;
  clientId: string;
  clientSecret: string;
  allowSignup: boolean;
  allowedDomains: string[];
}

/** The new provider starts off and untested. */
export function createSsoProvider(body: NewSsoProvider): Promise<SsoProvider> {
  return api("/admin/sso/providers", { method: "POST", body });
}

/**
 * A new issuer, client ID or secret turns the provider off until a new test
 * passes. A new issuer also disconnects its accounts.
 */
export type SsoProviderChanges = Partial<Omit<NewSsoProvider, "preset">> & {
  enabled?: boolean;
};

export function updateSsoProvider(
  id: string,
  body: SsoProviderChanges,
): Promise<SsoProvider> {
  return api(ssoProviderPath(id), { method: "PATCH", body });
}

export function deleteSsoProvider(id: string): Promise<null> {
  return api(ssoProviderPath(id), { method: "DELETE" });
}

/** Answers a URL to send this browser to. It works once, for 60 seconds. */
export function startSsoTest(id: string): Promise<{ url: string }> {
  return api(`${ssoProviderPath(id)}/test`, { method: "POST" });
}

// Signing keys

export function fetchSigningKeys(signal?: AbortSignal): Promise<SigningKey[]> {
  return api("/admin/keys", { signal });
}

/** Root only. */
export function rotateSigningKey(): Promise<SigningKey> {
  return api("/admin/keys/rotate", { method: "POST" });
}

// Settings

export function fetchSettings(signal?: AbortSignal): Promise<Settings> {
  return api("/admin/settings", { signal });
}

export function updateSettings(
  body: Partial<EditableSettings>,
): Promise<Settings> {
  return api("/admin/settings", { method: "PATCH", body });
}

/**
 * Sends a test email; `to` defaults to the test email address in settings,
 * or root's email when none is saved.
 */
export function sendSmtpTest(to?: string): Promise<null> {
  return api("/admin/settings/smtp/test", {
    method: "POST",
    body: to ? { to } : {},
  });
}

// Email templates

export function fetchTemplates(
  signal?: AbortSignal,
): Promise<TemplateSummary[]> {
  return api("/admin/email-templates", { signal });
}

export function fetchTemplate(
  name: TemplateName,
  signal?: AbortSignal,
): Promise<Template> {
  return api(templatePath(name), { signal });
}

export function saveTemplate(
  name: TemplateName,
  body: TemplateContent,
): Promise<Template> {
  return api(templatePath(name), { method: "PUT", body });
}

/** Drops the customization; the answer is the built-in template. */
export function resetTemplate(name: TemplateName): Promise<Template> {
  return api(templatePath(name), { method: "DELETE" });
}

export function previewTemplate(
  name: TemplateName,
  body: TemplateContent,
  signal?: AbortSignal,
): Promise<TemplateContent> {
  return api(`${templatePath(name)}/preview`, {
    method: "POST",
    body,
    signal,
  });
}

/** Sends the draft to the caller's own address. */
export function sendTemplateTest(
  name: TemplateName,
  body: TemplateContent,
): Promise<null> {
  return api(`${templatePath(name)}/test`, { method: "POST", body });
}

// Audit log

export interface AuditFilters {
  action: string;
  /** Matches the actor's id or label. */
  actor: string;
  ipAddress: string;
}

export function listAuditEvents(
  filters: AuditFilters,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page<AuditEvent>> {
  return api("/admin/audit-events", {
    query: {
      action: filters.action.trim(),
      actor: filters.actor.trim(),
      ipAddress: filters.ipAddress.trim(),
      cursor,
      limit: PAGE_SIZE,
    },
    signal,
  });
}

export function verifyAuditChain(): Promise<AuditVerification> {
  return api("/admin/audit-events/verify");
}
