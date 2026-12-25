import { computed, type Ref } from "vue";
import { useQuery } from "@pinia/colada";
import { errorMessage } from "~/services/api";
import type { SignInRange } from "~/services/types";
import {
  browserTimeZone,
  chartBars,
  coveredDays,
  methodShares,
  previousLabel,
  RANGE_LABELS,
} from "~/utils/signIns";
import { signInsQuery } from "~/queries/admin";

/**
 * Sign-ins over `range`, worded for the screen. While another range loads,
 * the numbers of the last one stay up under their own name.
 */
export function useSignIns(range: Ref<SignInRange>) {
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
      covered: coveredDays(data),
      methods: methodShares(data.methods),
      before: previousLabel(data.range),
      /** "in the last 3 months", for the lines that say there is nothing. */
      during: `in the last ${RANGE_LABELS[data.range]}`,
      empty: data.signedIn + data.failed === 0,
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
    signIns,
    /** Showing one range while another loads. */
    switching: computed(() => read.isPlaceholderData.value),
    loadError,
    reload: () => read.refetch(),
  };
}
