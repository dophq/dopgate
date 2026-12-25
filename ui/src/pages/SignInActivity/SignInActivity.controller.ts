import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { SignInRange } from "~/services/types";
import { useSignIns } from "~/composable/useSignIns";
import { RANGE_LABELS, rangeOptions, reasonShares } from "~/utils/signIns";
import { hourCells } from "~/utils/busyHours";

const OPTIONS = rangeOptions("30d", "3m", "6m", "12m");
const UNITS = { day: "Day", week: "Week", month: "Month" } as const;

/**
 * Sign-in activity page controller. The range is in the address, so a link
 * or a reload shows the same months.
 */
export function useSignInActivityController() {
  const route = useRoute();
  const router = useRouter();

  const range = computed<SignInRange>({
    get: () =>
      OPTIONS.find(({ value }) => value === route.query.range)?.value ?? "3m",
    set: (value) => void router.replace({ query: { range: value } }),
  });
  const { signIns, ...rest } = useSignIns(range);

  const activity = computed(() => {
    const read = signIns.value;
    if (!read) return null;
    return {
      ...read,
      unitName: UNITS[read.unit],
      reasons: reasonShares(read.reasons),
      cells: hourCells(read.hours),
    };
  });
  const subtitle = computed(
    () => signIns.value?.covered ?? `The last ${RANGE_LABELS[range.value]}`,
  );

  return { range, options: OPTIONS, activity, subtitle, ...rest };
}
