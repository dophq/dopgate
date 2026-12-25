import { defineInfiniteQueryOptions, defineQueryOptions } from "@pinia/colada";
import {
  fetchOverview,
  fetchSettings,
  fetchSignIns,
  fetchSigningKeys,
  fetchSsoPresets,
  fetchSsoProviders,
  fetchTemplate,
  fetchTemplates,
  fetchUser,
  fetchAgent,
  fetchUserIdentities,
  fetchUserSessions,
  listAdmins,
  listAgents,
  listUserTokens,
  type AgentFilters,
  listAuditEvents,
  listUsers,
  type AuditFilters,
  type UserFilters,
} from "~/services/admin.api";
import type {
  AdminUser,
  Agent,
  AuditEvent,
  Page,
  SignInRange,
  TemplateName,
} from "~/services/types";
import { keys } from "./keys";

/** How long the dashboard's numbers count as fresh. */
const OVERVIEW_FRESH_FOR = 30_000;

/** Everything on the dashboard apart from sign-ins. */
export const overviewQuery = defineQueryOptions({
  key: keys.dashboard.overview,
  query: ({ signal }) => fetchOverview(signal),
  staleTime: OVERVIEW_FRESH_FOR,
});

/** How long sign-in counts count as fresh. Reading them is slower. */
const SIGN_INS_FRESH_FOR = 60_000;

/**
 * Sign-ins over a range. The range comes back with the numbers, so a page
 * that keeps the old ones on screen while it loads still labels them right.
 */
export const signInsQuery = defineQueryOptions(
  ({ range, timeZone }: { range: SignInRange; timeZone: string }) => ({
    key: keys.dashboard.signIns(range, timeZone),
    query: async ({ signal }) => ({
      range,
      ...(await fetchSignIns(range, timeZone, signal)),
    }),
    staleTime: SIGN_INS_FRESH_FOR,
    // Counting reads a large part of the audit log.
    refetchOnWindowFocus: false,
  }),
);

/** Users matching the filters, a page at a time. */
export const usersQuery = defineInfiniteQueryOptions(
  (filters: UserFilters) => ({
    key: keys.users.list({ ...filters }),
    initialPageParam: null as string | null,
    getNextPageParam: (page: Page<AdminUser> | undefined) =>
      page?.nextCursor ?? null,
    query: ({ signal, pageParam }) => listUsers(filters, pageParam, signal),
    // Refetching on focus would refetch every page already loaded.
    refetchOnWindowFocus: false,
  }),
);

export const userQuery = defineQueryOptions((id: string) => ({
  key: keys.users.one(id),
  query: ({ signal }) => fetchUser(id, signal),
}));

export const userSessionsQuery = defineQueryOptions((id: string) => ({
  key: keys.users.sessions(id),
  query: ({ signal }) => fetchUserSessions(id, signal),
}));

/** The provider accounts a user can sign in with. */
export const userIdentitiesQuery = defineQueryOptions((id: string) => ({
  key: keys.users.identities(id),
  query: ({ signal }) => fetchUserIdentities(id, signal),
}));

/** A user's personal tokens. */
export const userTokensQuery = defineQueryOptions((id: string) => ({
  key: keys.users.tokens(id),
  query: async ({ signal }) => (await listUserTokens(id, signal)).items,
}));

/** The first page of agents a user owns. */
export const userAgentsQuery = defineQueryOptions((id: string) => ({
  key: keys.agents.list({ owner: id }),
  query: async ({ signal }) =>
    (await listAgents({ search: "", status: null, owner: id }, null, signal))
      .items,
}));

/** Agents matching the filters, a page at a time. */
export const agentsQuery = defineInfiniteQueryOptions(
  (filters: AgentFilters) => ({
    key: keys.agents.list({ ...filters }),
    initialPageParam: null as string | null,
    getNextPageParam: (page: Page<Agent> | undefined) =>
      page?.nextCursor ?? null,
    query: ({ signal, pageParam }) => listAgents(filters, pageParam, signal),
    refetchOnWindowFocus: false,
  }),
);

export const agentQuery = defineQueryOptions((id: string) => ({
  key: keys.agents.one(id),
  query: ({ signal }) => fetchAgent(id, signal),
}));

/** Root and every admin, root first. */
export const adminsQuery = defineQueryOptions({
  key: keys.admins,
  query: async ({ signal }) => (await listAdmins(signal)).items,
});

export const templatesQuery = defineQueryOptions({
  key: keys.templates.list,
  query: ({ signal }) => fetchTemplates(signal),
});

export const templateQuery = defineQueryOptions((name: TemplateName) => ({
  key: keys.templates.one(name),
  query: ({ signal }) => fetchTemplate(name, signal),
  // A refetch on focus would not touch the draft, but there's no need.
  refetchOnWindowFocus: false,
}));

/** Every provider, with the callback URL and what the server is missing. */
export const ssoProvidersQuery = defineQueryOptions({
  key: keys.sso.providers,
  query: ({ signal }) => fetchSsoProviders(signal),
});

export const ssoPresetsQuery = defineQueryOptions({
  key: keys.sso.presets,
  query: ({ signal }) => fetchSsoPresets(signal),
  // They are compiled into the server.
  staleTime: Infinity,
});

export const settingsQuery = defineQueryOptions({
  key: keys.settings,
  query: ({ signal }) => fetchSettings(signal),
});

export const signingKeysQuery = defineQueryOptions({
  key: keys.signingKeys,
  query: ({ signal }) => fetchSigningKeys(signal),
});

/** The audit log, newest first, a page at a time. */
export const auditEventsQuery = defineInfiniteQueryOptions(
  (filters: AuditFilters) => ({
    key: keys.audit.events({ ...filters }),
    initialPageParam: null as string | null,
    getNextPageParam: (page: Page<AuditEvent> | undefined) =>
      page?.nextCursor ?? null,
    query: ({ signal, pageParam }) =>
      listAuditEvents(filters, pageParam, signal),
    refetchOnWindowFocus: false,
  }),
);
