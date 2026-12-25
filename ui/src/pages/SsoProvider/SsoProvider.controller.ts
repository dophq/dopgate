import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useQuery } from "@pinia/colada";
import { errorMessage, hasCode } from "~/services/api";
import {
  deleteSsoProvider,
  startSsoTest,
  updateSsoProvider,
  type SsoProviderChanges,
} from "~/services/admin.api";
import type { SsoProvider } from "~/services/types";
import { ssoPresetsQuery, ssoProvidersQuery } from "~/queries/admin";
import { useInvalidate } from "~/queries/invalidate";
import { formatDateTime, formatRelativeTime } from "~/utils/format";
import {
  issuerChanged,
  issuerProblem,
  issuerRefused,
  outsideDomains,
  splitDomains,
  ssoStartUrl,
  ssoState,
  testFailure,
} from "~/utils/sso";
import { asksForIssuer, ssoGuide } from "~/utils/ssoGuides";
import type { Fact } from "~/components/app/FactList.vue";

/** Actions that ask before they run. */
export type ProviderConfirm = "disable" | "remove" | "connection";

export interface ConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
  confirmWord?: string;
}

/**
 * How old the server's record of a pass may be to count as just now. Coming
 * back takes seconds, but the page can load slowly and the clock here can
 * differ from the server's.
 */
const JUST_NOW_MS = 10 * 60 * 1000;

/**
 * Provider page controller: finish setting a provider up with a test
 * sign-in, turn it on and off, change it, and remove it.
 *
 * A test leaves the console for the provider and comes back here with
 * `?tested=1` or `?error=<reason>`. Both are read once and then dropped
 * from the address, so a reload doesn't show an old result.
 */
export function useSsoProviderController() {
  const route = useRoute();
  const router = useRouter();
  const invalidate = useInvalidate();

  const id = computed(() => String(route.params.id ?? ""));
  const providersRead = useQuery(ssoProvidersQuery);
  const presetsRead = useQuery(ssoPresetsQuery);

  const list = computed(() => providersRead.data.value ?? null);
  const provider = computed<SsoProvider | null>(
    () => list.value?.providers.find((item) => item.id === id.value) ?? null,
  );
  // The list can be loaded and still be too old to have this provider.
  const loadError = computed(() =>
    providersRead.error.value &&
    !providersRead.isLoading.value &&
    !provider.value
      ? errorMessage(providersRead.error.value, "Couldn't load this provider.")
      : null,
  );
  /** Loaded, and this one isn't there: removed, or a wrong address. */
  const missing = computed(
    () =>
      list.value !== null &&
      provider.value === null &&
      loadError.value === null &&
      !providersRead.isLoading.value,
  );

  const preset = computed(() => {
    const shown = provider.value;
    if (!shown) return null;
    return (
      presetsRead.data.value?.find((item) => item.id === shown.preset) ?? {
        id: shown.preset,
        label: shown.displayName,
        hint: "",
        issuer: "",
        buttonLabel: shown.displayName,
        protocol: shown.protocol,
      }
    );
  });
  const guide = computed(() => (preset.value ? ssoGuide(preset.value) : null));
  const asksIssuer = computed(
    () => preset.value !== null && asksForIssuer(preset.value),
  );
  const state = computed(() =>
    provider.value ? ssoState(provider.value) : null,
  );

  // What the last test said
  const failedReason = ref<string | null>(null);
  const saysTested = ref(false);
  /** Why a test couldn't start, from the add page. */
  const error = ref<string | null>(
    typeof window.history.state?.testError === "string"
      ? window.history.state.testError
      : null,
  );
  const { tested, error: reason } = route.query;
  if (typeof reason === "string" && reason) failedReason.value = reason;
  else if (tested === "1") saysTested.value = true;
  if (tested !== undefined || reason !== undefined)
    void router.replace({ name: "sso-provider", params: { id: id.value } });
  if (error.value !== null)
    window.history.replaceState(
      { ...window.history.state, testError: null },
      "",
    );

  // Anyone can write `?tested=1`, and a bookmark can keep it, so the
  // server's own record has to show a pass from just now.
  const justTested = computed(() => {
    const at = provider.value?.testedAt;
    return (
      saysTested.value &&
      at != null &&
      Date.now() - new Date(at).getTime() < JUST_NOW_MS
    );
  });
  const failure = computed(() =>
    failedReason.value && guide.value
      ? testFailure(failedReason.value, guide.value)
      : null,
  );
  /** Who passed the test couldn't sign in to the app with that email. */
  const testerShutOut = computed(
    () =>
      provider.value !== null &&
      outsideDomains(provider.value.testedEmail, provider.value.allowedDomains),
  );

  // Drafts follow the loaded provider until edited.
  const domains = ref("");
  const displayName = ref("");
  const allowSignup = ref(true);
  const issuer = ref("");
  const clientId = ref("");
  const clientSecret = ref("");

  const domainsText = (from: SsoProvider) => from.allowedDomains.join(", ");

  // A newer copy replaces each draft that still shows the old value, so
  // saving one card never wipes edits in the other.
  watch(
    provider,
    (next, previous) => {
      if (!next) return;
      const fresh = previous?.id !== next.id ? null : previous;
      if (!fresh || domains.value === domainsText(fresh))
        domains.value = domainsText(next);
      if (!fresh || displayName.value === fresh.displayName)
        displayName.value = next.displayName;
      if (!fresh || allowSignup.value === fresh.allowSignup)
        allowSignup.value = next.allowSignup;
      if (!fresh || issuer.value === fresh.issuer) issuer.value = next.issuer;
      if (!fresh || clientId.value === fresh.clientId)
        clientId.value = next.clientId;
    },
    { immediate: true },
  );

  /** The changed fields of "Who can sign in", as the API takes them. */
  const accessChanges = computed<SsoProviderChanges>(() => {
    const saved = provider.value;
    const changes: SsoProviderChanges = {};
    if (!saved) return changes;
    if (displayName.value.trim() !== saved.displayName)
      changes.displayName = displayName.value.trim();
    const typed = splitDomains(domains.value);
    if (typed.join() !== saved.allowedDomains.join())
      changes.allowedDomains = typed;
    if (allowSignup.value !== saved.allowSignup)
      changes.allowSignup = allowSignup.value;
    return changes;
  });
  const connectionChanges = computed<SsoProviderChanges>(() => {
    const saved = provider.value;
    const changes: SsoProviderChanges = {};
    if (!saved) return changes;
    if (asksIssuer.value && issuerChanged(saved.issuer, issuer.value))
      changes.issuer = issuer.value.trim();
    if (clientId.value.trim() !== saved.clientId)
      changes.clientId = clientId.value.trim();
    if (clientSecret.value.trim())
      changes.clientSecret = clientSecret.value.trim();
    return changes;
  });
  const accessDirty = computed(
    () => Object.keys(accessChanges.value).length > 0,
  );
  const connectionDirty = computed(
    () => Object.keys(connectionChanges.value).length > 0,
  );

  const busy = ref<string | null>(null);
  const notice = ref<string | null>(null);
  /** The card whose footer says "Saved", until the next action. */
  const saved = ref<"access" | "connection" | null>(null);
  const accessError = ref<string | null>(null);
  const issuerError = ref<string | null>(null);
  const clientIdError = ref<string | null>(null);
  const connectionError = ref<string | null>(null);

  function clearMessages(): void {
    error.value = null;
    notice.value = null;
    saved.value = null;
  }

  /** Why Test and Turn on are off, or null when they work. */
  const blocked = computed<string | null>(() => {
    if (!list.value || !provider.value) return null;
    if (!list.value.publicUrlSecure)
      return "Set an https:// address for Dopgate first.";
    if (!provider.value.secretReadable)
      return list.value.canStoreSecrets
        ? "Enter the client secret again first."
        : "Set a service key first.";
    if (accessDirty.value || connectionDirty.value)
      return "Save or discard your changes first.";
    return null;
  });

  /** What to say about a failure. A removed provider leaves the page. */
  async function explain(cause: unknown, fallback: string): Promise<string> {
    if (hasCode(cause, "SSO_PROVIDER_NOT_FOUND"))
      await invalidate.ssoProviderRemoved(id.value);
    return errorMessage(cause, fallback);
  }

  async function test(): Promise<void> {
    if (busy.value || blocked.value) return;
    busy.value = "test";
    clearMessages();
    try {
      const { url } = await startSsoTest(id.value);
      if (left) return;
      window.location.assign(url);
      // Stays busy: the browser is on its way to the provider.
    } catch (cause) {
      error.value = await explain(cause, "Couldn't start the test.");
      busy.value = null;
    }
  }

  let left = false;
  onBeforeUnmount(() => (left = true));

  // Coming back with the Back button can restore this page as it was left,
  // with the test still "starting".
  function onPageShow(event: PageTransitionEvent): void {
    if (event.persisted && busy.value === "test") busy.value = null;
  }
  onMounted(() => window.addEventListener("pageshow", onPageShow));
  onBeforeUnmount(() => window.removeEventListener("pageshow", onPageShow));

  async function turnOn(): Promise<void> {
    if (busy.value || blocked.value) return;
    busy.value = "enable";
    clearMessages();
    try {
      const next = await updateSsoProvider(id.value, { enabled: true });
      await invalidate.ssoProviderChanged(next);
      saysTested.value = false;
      failedReason.value = null;
      notice.value = `${next.displayName} is on. Your users can sign in with it.`;
    } catch (cause) {
      error.value = errorMessage(cause, "Couldn't turn the provider on.");
      // Someone else may have changed the credentials since the test.
      await invalidate.ssoProvidersChanged();
    } finally {
      busy.value = null;
    }
  }

  async function saveAccess(): Promise<void> {
    if (busy.value || !accessDirty.value) return;
    busy.value = "access";
    clearMessages();
    accessError.value = null;
    try {
      const next = await updateSsoProvider(id.value, accessChanges.value);
      domains.value = domainsText(next);
      displayName.value = next.displayName;
      allowSignup.value = next.allowSignup;
      await invalidate.ssoProviderChanged(next);
      saved.value = "access";
    } catch (cause) {
      accessError.value = await explain(cause, "Couldn't save the changes.");
    } finally {
      busy.value = null;
    }
  }

  function discardAccess(): void {
    if (!provider.value) return;
    domains.value = domainsText(provider.value);
    displayName.value = provider.value.displayName;
    allowSignup.value = provider.value.allowSignup;
    accessError.value = null;
  }

  function clearConnectionErrors(): void {
    issuerError.value = null;
    clientIdError.value = null;
    connectionError.value = null;
  }

  /** The new issuer would disconnect these accounts. */
  const disconnects = computed(() =>
    connectionChanges.value.issuer === undefined
      ? 0
      : (provider.value?.linkedAccounts ?? 0),
  );

  /** Saves, or asks first when it cuts anyone off. */
  async function saveConnection(): Promise<void> {
    if (busy.value || !connectionDirty.value) return;
    clearConnectionErrors();
    if (connectionChanges.value.issuer !== undefined)
      issuerError.value = issuerProblem(
        issuer.value,
        preset.value?.issuer ?? "",
      );
    if (!clientId.value.trim()) clientIdError.value = "Enter the client ID.";
    if (issuerError.value || clientIdError.value) return;
    if (provider.value?.enabled || disconnects.value > 0) {
      ask("connection");
      return;
    }
    busy.value = "connection";
    await applyConnection();
    busy.value = null;
  }

  async function applyConnection(): Promise<void> {
    clearMessages();
    try {
      const next = await updateSsoProvider(id.value, connectionChanges.value);
      issuer.value = next.issuer;
      clientId.value = next.clientId;
      clientSecret.value = "";
      // The last result was about the old details.
      failedReason.value = null;
      saysTested.value = false;
      await invalidate.ssoProviderChanged(next);
      saved.value = "connection";
    } catch (cause) {
      const message = await explain(cause, "Couldn't save the changes.");
      if (issuerRefused(cause)) issuerError.value = message;
      else connectionError.value = message;
    }
  }

  function discardConnection(): void {
    if (!provider.value) return;
    issuer.value = provider.value.issuer;
    clientId.value = provider.value.clientId;
    clientSecret.value = "";
    clearConnectionErrors();
  }

  // Confirmed actions
  const confirming = ref<ProviderConfirm | null>(null);
  const confirmError = ref<string | null>(null);
  // Written when the dialog opens. The provider changes or goes away while
  // the dialog is still on screen.
  const confirmCopy = ref<ConfirmCopy>({
    title: "",
    description: "",
    confirmLabel: "",
  });

  function describe(kind: ProviderConfirm, shown: SsoProvider): ConfirmCopy {
    const name = shown.displayName;
    const linked = shown.linkedAccounts;
    const accounts = linked === 1 ? "account" : "accounts";
    const stay = `The ${linked} linked ${accounts} ${linked === 1 ? "stays" : "stay"} linked`;
    if (kind === "remove")
      return {
        title: `Remove ${name}?`,
        description:
          linked > 0
            ? `This disconnects ${linked} ${accounts}. The accounts stay, and people can still sign in with a password or an emailed code.`
            : "No accounts are linked to it. This can't be undone.",
        confirmLabel: "Remove provider",
        confirmWord: name,
      };
    if (kind === "connection" && disconnects.value > 0) {
      const cut = `disconnects its ${linked} linked ${accounts}. The accounts stay.`;
      return {
        title: "Save the new issuer?",
        description: shown.enabled
          ? `This ${cut} It also turns ${name} off until a new test passes and you turn it back on.`
          : `This ${cut}`,
        confirmLabel: "Save and disconnect",
      };
    }
    if (kind === "connection")
      return {
        title: `Save and turn ${name} off?`,
        description:
          `People can't sign in with ${name} until a new test passes and you turn it back on.` +
          (linked > 0 ? ` ${stay}.` : ""),
        confirmLabel: "Save and turn off",
      };
    return {
      title: `Turn ${name} off?`,
      description:
        `People can't sign in with ${name} until you turn it back on. ` +
        (linked > 0
          ? `${stay}, and you won't need a new test.`
          : "You won't need a new test."),
      confirmLabel: "Turn off",
    };
  }

  function ask(kind: ProviderConfirm): void {
    if (!provider.value) return;
    confirmError.value = null;
    confirmCopy.value = describe(kind, provider.value);
    confirming.value = kind;
  }

  function cancelConfirm(): void {
    if (!busy.value) confirming.value = null;
  }

  async function confirm(): Promise<void> {
    const kind = confirming.value;
    if (!kind || busy.value) return;
    busy.value = kind;
    confirmError.value = null;
    try {
      if (kind === "connection") {
        // A refused field shows its message in the card, not the dialog.
        await applyConnection();
      } else if (kind === "disable") {
        clearMessages();
        const next = await updateSsoProvider(id.value, { enabled: false });
        await invalidate.ssoProviderChanged(next);
        failedReason.value = null;
        saysTested.value = false;
        notice.value = `${next.displayName} is off. Nobody can sign in with it.`;
      } else {
        const removed = id.value;
        await deleteSsoProvider(removed);
        confirming.value = null;
        // Before the list changes, or this page says the provider is gone.
        // An admin who has moved on meanwhile stays where they are.
        if (!left) await router.push({ name: "sso" });
        await invalidate.ssoProviderRemoved(removed);
        return;
      }
      confirming.value = null;
    } catch (cause) {
      const message = await explain(cause, "That didn't work. Try again.");
      // The dialog is about a provider that the page no longer has.
      if (hasCode(cause, "SSO_PROVIDER_NOT_FOUND")) confirming.value = null;
      else confirmError.value = message;
    } finally {
      busy.value = null;
    }
  }

  const startUrl = computed(() =>
    list.value ? ssoStartUrl(list.value.callbackUrl, id.value) : "",
  );

  /** "just now" in the first minute, then the exact time. */
  function when(iso: string): string {
    const age = formatRelativeTime(iso);
    return age === "just now" ? age : formatDateTime(iso);
  }

  const facts = computed<Fact[]>(() => {
    const shown = provider.value;
    if (!shown || !list.value) return [];
    return [
      { label: "Provider ID", value: shown.id, copy: true },
      { label: "Callback URL", value: list.value.callbackUrl, copy: true },
      { label: "Linked accounts", value: String(shown.linkedAccounts) },
      {
        label: "Last test",
        value: shown.testedAt ? when(shown.testedAt) : "Never passed",
      },
      { label: "Added", value: when(shown.createdAt) },
    ];
  });

  async function reload(): Promise<void> {
    await Promise.all([providersRead.refetch(), presetsRead.refetch()]);
  }

  return {
    list,
    provider,
    loadError,
    missing,
    preset,
    guide,
    asksIssuer,
    state,
    justTested,
    failure,
    testerShutOut,
    domains,
    displayName,
    allowSignup,
    issuer,
    clientId,
    clientSecret,
    accessDirty,
    connectionDirty,
    busy,
    notice,
    error,
    saved,
    accessError,
    issuerError,
    clientIdError,
    connectionError,
    blocked,
    test,
    turnOn,
    saveAccess,
    discardAccess,
    saveConnection,
    discardConnection,
    confirming,
    confirmError,
    confirmCopy,
    ask,
    cancelConfirm,
    confirm,
    startUrl,
    facts,
    reload,
  };
}
