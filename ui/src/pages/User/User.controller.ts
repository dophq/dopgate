import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useQuery } from "@pinia/colada";
import { errorMessage, hasCode } from "~/services/api";
import {
  deleteUser,
  deleteUserIdentity,
  disableUser,
  enableUser,
  revokeUserSession,
  revokeUserSessions,
  revokeUserToken,
  sendPasswordReset,
  updateUser,
} from "~/services/admin.api";
import type { AdminUser, PersonalToken, SsoIdentity } from "~/services/types";
import {
  ssoProvidersQuery,
  userAgentsQuery,
  userIdentitiesQuery,
  userQuery,
  userSessionsQuery,
  userTokensQuery,
} from "~/queries/admin";
import { useInvalidate } from "~/queries/invalidate";
import { formatDateTime } from "~/utils/format";
import { outsideDomains } from "~/utils/sso";
import {
  PUBLIC_METADATA_MAX_BYTES,
  formatJson,
  jsonBytes,
  parseJsonObject,
} from "~/utils/json";

/** Actions that ask before they run. */
export type ConfirmKind = "disable" | "delete" | "sign-out-all";

/** One line of the facts beside the cards. */
export interface UserFact {
  label: string;
  value: string;
  mono?: boolean;
  copy?: boolean;
}

/**
 * User page controller: one of your app's users, with their profile,
 * sessions and metadata, and what an admin may do to them. Every admin
 * manages every user; admins themselves live on the Admins page.
 */
export function useUserController() {
  const route = useRoute();
  const router = useRouter();
  const invalidate = useInvalidate();

  const id = computed(() => String(route.params.id ?? ""));
  const userRead = useQuery(() => userQuery(id.value));
  const sessionsRead = useQuery(() => userSessionsQuery(id.value));
  const identitiesRead = useQuery(() => userIdentitiesQuery(id.value));
  const providersRead = useQuery(ssoProvidersQuery);
  const tokensRead = useQuery(() => userTokensQuery(id.value));
  const agentsRead = useQuery(() => userAgentsQuery(id.value));

  const user = computed<AdminUser | null>(() => userRead.data.value ?? null);
  // A failed refresh keeps the page and its drafts, unless the user is gone.
  const loadError = computed(() =>
    userRead.error.value &&
    !userRead.isLoading.value &&
    (!user.value || hasCode(userRead.error.value, "NOT_FOUND"))
      ? errorMessage(userRead.error.value, "Couldn't load this user.")
      : null,
  );
  const sessions = computed(() => sessionsRead.data.value ?? null);
  const sessionsError = computed(() =>
    sessionsRead.error.value
      ? errorMessage(sessionsRead.error.value, "Couldn't load sessions.")
      : null,
  );

  // Signing out one session doesn't ask, like on the Account page.
  const endingSession = ref<string | null>(null);
  const sessionError = ref<string | null>(null);

  async function signOutSession(sessionId: string): Promise<void> {
    if (endingSession.value) return;
    endingSession.value = sessionId;
    sessionError.value = null;
    try {
      await revokeUserSession(id.value, sessionId);
      await invalidate.userSessionsChanged(id.value);
    } catch (cause) {
      sessionError.value = errorMessage(
        cause,
        "Couldn't sign out that session.",
      );
    } finally {
      endingSession.value = null;
    }
  }

  const identities = computed(() => identitiesRead.data.value ?? null);
  const identitiesError = computed(() =>
    identitiesRead.error.value
      ? errorMessage(
          identitiesRead.error.value,
          "Couldn't load connected providers.",
        )
      : null,
  );

  /** The provider as an admin set it up, or undefined until that loads. */
  const setUp = (identity: SsoIdentity) =>
    providersRead.data.value?.providers.find(
      (item) => item.id === identity.provider.id,
    );
  /** Turned-off providers keep their links but refuse sign-ins. */
  const isOff = (identity: SsoIdentity) => setUp(identity)?.enabled === false;

  /** What signing in with the account's own email does after the link goes. */
  function relinks(identity: SsoIdentity, email: string): string {
    const name = identity.provider.displayName;
    const provider = setUp(identity);
    if (provider && outsideDomains(email, provider.allowedDomains))
      return `${email} isn't on an allowed domain for ${name}, so signing in there won't link it again.`;
    const signingIn = `signing in with it as ${email} links it again.`;
    if (!provider) return `If ${name} is on, ${signingIn}`;
    return provider.enabled
      ? `Signing in with ${name} as ${email} links it again.`
      : `Once ${name} is on again, ${signingIn}`;
  }

  // Disconnecting asks first: a link made from the user's own account page
  // can have another email, and signing in there then doesn't find this
  // account again.
  const toDisconnect = ref<SsoIdentity | null>(null);
  const disconnecting = ref(false);
  const disconnectError = ref<string | null>(null);

  const disconnectWarning = computed(() => {
    const identity = toDisconnect.value;
    if (!identity || !user.value) return "";
    const name = identity.provider.displayName;
    const own = user.value.email;
    let after = `This link has no email, so signing in with ${name} may not open this account again.`;
    if (identity.email?.toLowerCase() === own.toLowerCase())
      after = relinks(identity, identity.email);
    else if (identity.email)
      after = `${name} has this person as ${identity.email}, not ${own}. Signing in there won't open this account again, and can make a new one.`;
    return `${after} Open sessions stay signed in.`;
  });

  function askDisconnect(identity: SsoIdentity): void {
    disconnectError.value = null;
    toDisconnect.value = identity;
  }

  function cancelDisconnect(): void {
    if (!disconnecting.value) toDisconnect.value = null;
  }

  async function disconnect(): Promise<void> {
    const identity = toDisconnect.value;
    if (!identity || disconnecting.value) return;
    disconnecting.value = true;
    disconnectError.value = null;
    try {
      await deleteUserIdentity(id.value, identity.id);
    } catch (cause) {
      // The user or another admin was faster, and the link is gone.
      if (!hasCode(cause, "SSO_IDENTITY_NOT_FOUND")) {
        disconnectError.value = errorMessage(
          cause,
          `Couldn't disconnect ${identity.provider.displayName}.`,
        );
        disconnecting.value = false;
        return;
      }
    }
    await invalidate.userIdentitiesChanged(id.value);
    toDisconnect.value = null;
    disconnecting.value = false;
  }

  /** "Password, email code, or Google", once every way is known. */
  function signInWays(hasPassword: boolean): string {
    const own = hasPassword ? ["Password", "email code"] : ["Email code"];
    const linked = identities.value;
    // A link counts only while its provider is on, so it takes both reads.
    const waitsFor = !linked
      ? identitiesRead
      : linked.length > 0 && !providersRead.data.value
        ? providersRead
        : null;
    if (!linked || waitsFor)
      return waitsFor?.error.value
        ? `${own.join(", ")} (couldn't load providers)`
        : "Loading…";
    const names = linked
      .filter((item) => !isOff(item))
      .map((item) => item.provider.displayName);
    return new Intl.ListFormat("en", { type: "disjunction" }).format([
      ...own,
      ...names,
    ]);
  }

  const facts = computed<UserFact[]>(() => {
    const shown = user.value;
    if (!shown) return [];
    return [
      { label: "User ID", value: shown.id, mono: true, copy: true },
      { label: "Created", value: formatDateTime(shown.createdAt) },
      { label: "Last sign-in", value: formatDateTime(shown.lastSignInAt) },
      { label: "Signs in with", value: signInWays(shown.hasPassword) },
    ];
  });

  const tokens = computed(() => tokensRead.data.value ?? null);
  const tokensError = computed(() =>
    tokensRead.error.value
      ? errorMessage(tokensRead.error.value, "Couldn't load personal tokens.")
      : null,
  );
  const agents = computed(() => agentsRead.data.value ?? null);
  const agentsError = computed(() =>
    agentsRead.error.value
      ? errorMessage(agentsRead.error.value, "Couldn't load agents.")
      : null,
  );

  // Revoking a personal token asks first.
  const tokenToRevoke = ref<PersonalToken | null>(null);
  const revoking = ref(false);
  const revokeError = ref<string | null>(null);

  function askRevoke(token: PersonalToken): void {
    revokeError.value = null;
    tokenToRevoke.value = token;
  }

  function cancelRevoke(): void {
    if (!revoking.value) tokenToRevoke.value = null;
  }

  async function revokeToken(): Promise<void> {
    const token = tokenToRevoke.value;
    if (!token || revoking.value) return;
    revoking.value = true;
    revokeError.value = null;
    try {
      await revokeUserToken(id.value, token.id);
      // The list first, so the dialog doesn't give focus back to a button
      // that is about to go.
      await invalidate.userTokensChanged(id.value);
      tokenToRevoke.value = null;
      notice.value = `Revoked the personal token “${token.name}”.`;
    } catch (cause) {
      revokeError.value = errorMessage(cause, "Couldn't revoke the token.");
    } finally {
      revoking.value = false;
    }
  }

  /** Every admin manages every user, once the user has loaded. */
  const canManage = computed(() => user.value !== null);
  const canDisableOrDelete = canManage;

  // Profile and metadata drafts follow the loaded user until edited.
  const displayName = ref("");
  const publicMetadata = ref("{}");
  const privateMetadata = ref("{}");

  // A newer copy of the user replaces each draft that still shows the old
  // value, so saving one section never wipes edits in another.
  watch(
    user,
    (next, previous) => {
      if (!next) return;
      const same = previous?.id === next.id;
      if (!same || displayName.value === (previous?.displayName ?? ""))
        displayName.value = next.displayName ?? "";
      if (
        !same ||
        publicMetadata.value === formatJson(previous?.publicMetadata)
      )
        publicMetadata.value = formatJson(next.publicMetadata);
      if (
        !same ||
        privateMetadata.value === formatJson(previous?.privateMetadata)
      )
        privateMetadata.value = formatJson(next.privateMetadata);
    },
    { immediate: true },
  );

  const userMetadata = computed(() =>
    formatJson(user.value?.userMetadata ?? {}),
  );
  const profileDirty = computed(
    () => (user.value?.displayName ?? "") !== displayName.value.trim(),
  );
  const metadataDirty = computed(() => {
    if (!user.value) return false;
    return (
      publicMetadata.value !== formatJson(user.value.publicMetadata) ||
      privateMetadata.value !== formatJson(user.value.privateMetadata)
    );
  });

  const busy = ref<string | null>(null);
  const error = ref<string | null>(null);
  const notice = ref<string | null>(null);
  /** The card whose footer says "Saved", until the next action. */
  const saved = ref<"profile" | "metadata" | null>(null);

  async function run(
    name: string,
    action: () => Promise<void>,
    fallback: string,
  ): Promise<boolean> {
    if (busy.value) return false;
    busy.value = name;
    error.value = null;
    notice.value = null;
    saved.value = null;
    try {
      await action();
      return true;
    } catch (cause) {
      error.value = errorMessage(cause, fallback);
      return false;
    } finally {
      busy.value = null;
    }
  }

  async function changed(next: AdminUser): Promise<void> {
    await invalidate.userChanged(next);
  }

  function saveProfile(): Promise<boolean> {
    return run(
      "profile",
      async () => {
        // An empty string clears the name. The server reads null as "leave
        // it as it is".
        const next = await updateUser(id.value, {
          displayName: displayName.value.trim(),
        });
        displayName.value = next.displayName ?? "";
        await changed(next);
        saved.value = "profile";
      },
      "Couldn't save the profile.",
    );
  }

  function discardProfile(): void {
    displayName.value = user.value?.displayName ?? "";
  }

  function discardMetadata(): void {
    publicMetadata.value = formatJson(user.value?.publicMetadata);
    privateMetadata.value = formatJson(user.value?.privateMetadata);
  }

  /** Why the metadata can't be saved yet, or null when it can. */
  const metadataError = computed(() => {
    const pub = parseJsonObject(publicMetadata.value);
    const priv = parseJsonObject(privateMetadata.value);
    if (!pub.ok) return "Fix the public metadata first.";
    if (!priv.ok) return "Fix the private metadata first.";
    // It travels in every access token, so the server refuses more.
    if (jsonBytes(pub.value) > PUBLIC_METADATA_MAX_BYTES) {
      return "Public metadata is over 1 KB. Shorten it first.";
    }
    return null;
  });

  function saveMetadata(): Promise<boolean> {
    const pub = parseJsonObject(publicMetadata.value);
    const priv = parseJsonObject(privateMetadata.value);
    if (!pub.ok || !priv.ok || metadataError.value !== null) {
      return Promise.resolve(false);
    }
    return run(
      "metadata",
      async () => {
        const next = await updateUser(id.value, {
          publicMetadata: pub.value,
          privateMetadata: priv.value,
        });
        publicMetadata.value = formatJson(next.publicMetadata);
        privateMetadata.value = formatJson(next.privateMetadata);
        await changed(next);
        saved.value = "metadata";
      },
      "Couldn't save the metadata.",
    );
  }

  function enable(): Promise<boolean> {
    return run(
      "enable",
      async () => {
        await changed(await enableUser(id.value));
        notice.value = "Account turned back on.";
      },
      "Couldn't turn the account on.",
    );
  }

  function markVerified(): Promise<boolean> {
    return run(
      "verify",
      async () => {
        await changed(await updateUser(id.value, { emailVerified: true }));
        notice.value = "Email marked as verified.";
      },
      "Couldn't mark the email as verified.",
    );
  }

  function sendReset(): Promise<boolean> {
    return run(
      "reset",
      async () => {
        await sendPasswordReset(id.value);
        await invalidate.recorded();
        notice.value = `Sent a password reset code to ${user.value?.email ?? "the user"}.`;
      },
      "Couldn't send the reset code.",
    );
  }

  // Confirmed actions
  const confirming = ref<ConfirmKind | null>(null);
  const confirmError = ref<string | null>(null);

  function ask(kind: ConfirmKind): void {
    confirmError.value = null;
    confirming.value = kind;
  }

  function cancelConfirm(): void {
    if (!busy.value) confirming.value = null;
  }

  // An admin who opens another page during a delete stays there.
  let left = false;
  onBeforeUnmount(() => (left = true));

  async function confirm(): Promise<void> {
    const kind = confirming.value;
    if (!kind || busy.value) return;
    busy.value = kind;
    confirmError.value = null;
    error.value = null;
    notice.value = null;
    saved.value = null;
    try {
      if (kind === "disable") {
        await changed(await disableUser(id.value));
        notice.value = "Account turned off. Its sessions have ended.";
      } else if (kind === "sign-out-all") {
        await revokeUserSessions(id.value);
        await invalidate.userSessionsChanged(id.value);
        notice.value = "Signed out everywhere.";
      } else {
        await deleteUser(id.value);
        confirming.value = null;
        void invalidate.usersChanged();
        if (!left) await router.push({ name: "users" });
        return;
      }
      confirming.value = null;
    } catch (cause) {
      confirmError.value = errorMessage(cause, "That didn't work. Try again.");
    } finally {
      busy.value = null;
    }
  }

  async function reload(): Promise<void> {
    await Promise.all([
      userRead.refetch(),
      sessionsRead.refetch(),
      identitiesRead.refetch(),
      providersRead.refetch(),
      tokensRead.refetch(),
      agentsRead.refetch(),
    ]);
  }

  return {
    id,
    user,
    loadError,
    sessions,
    sessionsError,
    endingSession,
    sessionError,
    signOutSession,
    identities,
    identitiesError,
    isOff,
    toDisconnect,
    disconnecting,
    disconnectError,
    disconnectWarning,
    askDisconnect,
    cancelDisconnect,
    disconnect,
    facts,
    tokens,
    tokensError,
    agents,
    agentsError,
    tokenToRevoke,
    revoking,
    revokeError,
    askRevoke,
    cancelRevoke,
    revokeToken,
    canManage,
    canDisableOrDelete,
    displayName,
    publicMetadata,
    privateMetadata,
    userMetadata,
    profileDirty,
    metadataDirty,
    metadataError,
    busy,
    error,
    notice,
    saved,
    saveProfile,
    saveMetadata,
    discardProfile,
    discardMetadata,
    enable,
    markVerified,
    sendReset,
    confirming,
    confirmError,
    ask,
    cancelConfirm,
    confirm,
    reload,
  };
}
