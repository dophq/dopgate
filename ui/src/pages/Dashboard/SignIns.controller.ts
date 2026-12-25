import { computed, ref } from "vue";
import { useQuery } from "@pinia/colada";
import { errorMessage } from "~/services/api";
import type { SignInRange } from "~/services/types";
import { signInsQuery } from "~/queries/admin";
import {
  browserTimeZone,
  chartBars,
  methodShares,
  previousLabel,
  RANGE_LABELS,
} from "~/utils/signIns";

const OPTIONS = (["7d", "30d"] as const).map((value) => ({
  value,
  label: RANGE_LABELS[value],
}));

/**
 * The Sign-ins panel: its own range and its own read, so switching the
 * range or a failed load leaves the rest of the dashboard alone. While
 * another range loads, the numbers of the last one stay up.
 */
export function useSignInsController() {
  const range = ref<SignInRange>("7d");
  const timeZone = browserTimeZone();
  const read = useQuery(() => ({
    ...signInsQuery({ range: range.value, timeZone }),
    placeholderData: (previous) => previous,
  }));

  const signIns = computed(() => {
    const data = read.data.value;
    if (!data) return null;
    return {
      ...data,
      bars: chartBars(data.range, data),
      before: previousLabel(data.range),
      methods: methodShares(data.methods),
      empty:
        data.signedIn + data.failed === 0
          ? `No sign-ins in the last ${RANGE_LABELS[data.range]}.`
          : null,
    };
  });

  const loadError = computed(() =>
    read.error.value && !read.isLoading.value && !signIns.value
      ? errorMessage(
          read.error.value,
          "The server returned an error. Try again, or check the server log.",
        )
      : null,
  );

  return {
    range,
    options: OPTIONS,
    signIns,
    /** Showing one range while another loads. */
    switching: computed(() => read.isPlaceholderData.value),
    loadError,
    reload: () => read.refetch(),
  };
}
