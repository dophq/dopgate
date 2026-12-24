import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useQuery } from "@pinia/colada";
import { ApiError, errorMessage } from "~/services/api";
import { createSsoProvider, startSsoTest } from "~/services/admin.api";
import type { SsoPreset } from "~/services/types";
import { ssoPresetsQuery, ssoProvidersQuery } from "~/queries/admin";
import { useInvalidate } from "~/queries/invalidate";
import { splitDomains } from "~/utils/sso";
import { asksForIssuer, ssoGuide } from "~/utils/ssoGuides";

/**
 * Add provider controller: pick a provider, make a client there, paste its
 * details, then save and go straight to a test sign-in. The pick lives in
 * the address (`?provider=google`), so the Back button returns to it.
 */
export function useSsoProviderNewController() {
  const route = useRoute();
  const router = useRouter();
  const invalidate = useInvalidate();
  const providersRead = useQuery(ssoProvidersQuery);
  const presetsRead = useQuery(ssoPresetsQuery);

  const list = computed(() => providersRead.data.value ?? null);
  const presets = computed(() => presetsRead.data.value ?? null);
  const loadError = computed(() => {
    for (const read of [providersRead, presetsRead]) {
      if (read.error.value && !read.isLoading.value)
        return errorMessage(read.error.value, "Couldn't load the providers.");
    }
    return null;
  });
  const ready = computed(
    () =>
      list.value !== null &&
      list.value.canStoreSecrets &&
      list.value.publicUrlSecure,
  );

  /** The picked provider, or null while there's none to show the form for. */
  const preset = computed<SsoPreset | null>(() => {
    if (!ready.value) return null;
    return (
      presets.value?.find((item) => item.id === route.query.provider) ?? null
    );
  });
  const guide = computed(() => (preset.value ? ssoGuide(preset.value) : null));
  const asksIssuer = computed(
    () => preset.value !== null && asksForIssuer(preset.value),
  );

  const draft = reactive({
    issuer: "",
    clientId: "",
    clientSecret: "",
    domains: "",
    displayName: "",
    allowSignup: true,
  });
  const errors = reactive<
    Record<"issuer" | "clientId" | "clientSecret", string | null>
  >({ issuer: null, clientId: null, clientSecret: null });
  const formError = ref<string | null>(null);
  const busy = ref<"save" | "test" | null>(null);
  let left = false;
  onBeforeUnmount(() => (left = true));

  function clearErrors(): void {
    errors.issuer = null;
    errors.clientId = null;
    errors.clientSecret = null;
    formError.value = null;
  }

  // One provider's client ID and secret mean nothing at another.
  watch(
    () => preset.value?.id,
    () => {
      draft.issuer = "";
      draft.clientId = "";
      draft.clientSecret = "";
      draft.displayName = preset.value?.buttonLabel ?? "";
      clearErrors();
    },
    { immediate: true },
  );

  function filled(): boolean {
    clearErrors();
    if (asksIssuer.value && !draft.issuer.trim())
      errors.issuer = "Enter the issuer URL.";
    if (!draft.clientId.trim()) errors.clientId = "Enter the client ID.";
    if (!draft.clientSecret.trim())
      errors.clientSecret = "Enter the client secret.";
    return !errors.issuer && !errors.clientId && !errors.clientSecret;
  }

  /**
   * Saves the provider, then opens its page or a test sign-in. Its page
   * takes this one's place in the history either way, so going back never
   * lands on a form that would add the provider twice. An admin who has
   * moved on meanwhile stays where they are.
   */
  async function save(andTest: boolean): Promise<void> {
    const picked = preset.value;
    if (!picked || busy.value || !filled()) return;
    busy.value = andTest ? "test" : "save";
    const stillHere = () => !left && route.query.provider === picked.id;
    try {
      const provider = await createSsoProvider({
        preset: picked.id,
        displayName: draft.displayName.trim(),
        ...(picked.protocol === "oidc"
          ? { issuer: asksIssuer.value ? draft.issuer.trim() : picked.issuer }
          : {}),
        clientId: draft.clientId.trim(),
        clientSecret: draft.clientSecret.trim(),
        allowSignup: draft.allowSignup,
        allowedDomains: splitDomains(draft.domains),
      });
      await invalidate.ssoProvidersChanged();
      if (stillHere()) await openProvider(provider.id, andTest, stillHere);
    } catch (cause) {
      if (!stillHere()) return;
      const message = errorMessage(cause, "Couldn't save the provider.");
      if (
        asksIssuer.value &&
        cause instanceof ApiError &&
        cause.hasCode("SSO_DISCOVERY_FAILED")
      )
        errors.issuer = message;
      else formError.value = message;
    } finally {
      busy.value = null;
    }
  }

  async function openProvider(
    id: string,
    andTest: boolean,
    stillHere: () => boolean,
  ): Promise<void> {
    const page = { name: "sso-provider", params: { id } };
    if (!andTest) {
      await router.replace(page);
      return;
    }
    let url: string;
    try {
      ({ url } = await startSsoTest(id));
    } catch (cause) {
      // The provider is saved, so its page says why the test didn't start.
      if (stillHere())
        await router.replace({
          ...page,
          state: { testError: errorMessage(cause, "Couldn't start the test.") },
        });
      return;
    }
    if (!stillHere()) return;
    // It answers with a failure when another navigation got in first.
    if (await router.replace(page)) return;
    window.location.assign(url);
  }

  function change(): void {
    void router.push({ name: "sso-new" });
  }

  function cancel(): void {
    void router.push({ name: "sso" });
  }

  async function reload(): Promise<void> {
    await Promise.all([providersRead.refetch(), presetsRead.refetch()]);
  }

  return {
    list,
    presets,
    loadError,
    ready,
    preset,
    guide,
    asksIssuer,
    draft,
    errors,
    formError,
    busy,
    save,
    change,
    cancel,
    reload,
  };
}
