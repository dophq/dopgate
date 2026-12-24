import { computed } from "vue";
import { useRouter } from "vue-router";
import { useQuery } from "@pinia/colada";
import { errorMessage } from "~/services/api";
import type { SsoProvider } from "~/services/types";
import { ssoPresetsQuery, ssoProvidersQuery } from "~/queries/admin";
import { formatDate } from "~/utils/format";
import { ssoState, type SsoState } from "~/utils/sso";
import { ssoGuide } from "~/utils/ssoGuides";

export interface ProviderRow {
  provider: SsoProvider;
  /** What it was made from, when the button label doesn't say so. */
  kind: string | null;
  state: SsoState;
  lastTest: string;
}

/**
 * Single sign-on list controller: the providers an admin has added, or
 * the ones to pick from while there are none.
 */
export function useSsoProvidersController() {
  const router = useRouter();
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

  const rows = computed<ProviderRow[]>(() =>
    (list.value?.providers ?? []).map((provider) => {
      const preset = presets.value?.find((item) => item.id === provider.preset);
      const kind = preset ? ssoGuide(preset).name : provider.preset;
      return {
        provider,
        kind: kind === provider.displayName ? null : kind,
        state: ssoState(provider),
        lastTest: provider.testedAt ? formatDate(provider.testedAt) : "Never",
      };
    }),
  );

  /** False while the server can't save a secret or run a test. */
  const ready = computed(
    () =>
      list.value !== null &&
      list.value.canStoreSecrets &&
      list.value.publicUrlSecure,
  );

  function open(row: ProviderRow): void {
    void router.push({ name: "sso-provider", params: { id: row.provider.id } });
  }

  function add(): void {
    void router.push({ name: "sso-new" });
  }

  async function reload(): Promise<void> {
    await Promise.all([providersRead.refetch(), presetsRead.refetch()]);
  }

  return { list, presets, rows, ready, loadError, open, add, reload };
}
