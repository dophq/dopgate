import { useQueryCache, type EntryKey } from "@pinia/colada";
import type {
  AdminUser,
  Agent,
  SsoProvider,
  SsoProviderList,
} from "~/services/types";
import { keys } from "./keys";

/**
 * Refreshes the cached reads a change affects, named after what changed.
 * Writes stay plain service calls; after the server confirms, they call
 * one of these. Every write is audited and may show on the dashboard, so
 * those two refresh too.
 * The returned promises never reject: a failed reload shows on the query.
 */
export function useInvalidate() {
  const cache = useQueryCache();

  const refresh = (...prefixes: EntryKey[]) =>
    Promise.allSettled([
      ...prefixes.map((key) => cache.invalidateQueries({ key })),
      cache.invalidateQueries({ key: keys.audit.root }),
      cache.invalidateQueries({ key: keys.dashboard.root }),
    ]).then(() => undefined);

  // The provider's page reads the list too. When the reload after a write
  // fails, the list still has to be right about what the server confirmed.
  function changeProviders(
    change: (providers: SsoProvider[]) => SsoProvider[],
  ): void {
    const list = cache.getQueryData<SsoProviderList>(keys.sso.providers);
    if (list)
      cache.setQueryData(keys.sso.providers, {
        ...list,
        providers: change(list.providers),
      });
  }

  return {
    /** A user changed: keep the server's copy and refresh the lists. */
    userChanged(user: AdminUser): Promise<void> {
      cache.setQueryData(keys.users.one(user.id), user);
      return refresh(["users", "list"], keys.users.sessions(user.id));
    },
    /** One or all of a user's sessions ended. */
    userSessionsChanged: (id: string) => refresh(keys.users.sessions(id)),
    /** Something was only audited, such as a password reset code sent. */
    recorded: () => refresh(),
    usersChanged: () => refresh(keys.users.root),
    /** An agent changed: keep the server's copy and refresh the lists. */
    agentChanged(agent: Agent): Promise<void> {
      cache.setQueryData(keys.agents.one(agent.id), agent);
      return refresh(["agents", "list"]);
    },
    agentsChanged: () => refresh(keys.agents.root),
    userTokensChanged: (userId: string) => refresh(keys.users.tokens(userId)),
    /** The provider's page counts its linked accounts. */
    userIdentitiesChanged: (userId: string) =>
      refresh(keys.users.identities(userId), keys.sso.providers),
    adminsChanged: () => refresh(keys.admins),
    templatesChanged: () => refresh(keys.templates.root),
    /** A provider was added or changed: put the server's copy in the list. */
    ssoProviderChanged(provider: SsoProvider): Promise<void> {
      changeProviders((providers) =>
        providers.some((item) => item.id === provider.id)
          ? providers.map((item) => (item.id === provider.id ? provider : item))
          : [...providers, provider],
      );
      return refresh(keys.sso.providers);
    },
    /** A provider is gone: take it out of the list. */
    ssoProviderRemoved(id: string): Promise<void> {
      changeProviders((providers) =>
        providers.filter((item) => item.id !== id),
      );
      return refresh(keys.sso.providers);
    },
    ssoProvidersChanged: () => refresh(keys.sso.providers),
    settingsChanged: () => refresh(keys.settings),
    signingKeysChanged: () => refresh(keys.signingKeys),
    accountChanged: () => refresh(keys.account.root),
  };
}
