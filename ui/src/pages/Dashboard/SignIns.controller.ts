import { ref } from "vue";
import type { SignInRange } from "~/services/types";
import { useSignIns } from "~/composable/useSignIns";
import { rangeOptions } from "~/utils/signIns";

/**
 * The Sign-ins panel: its own range and its own read, so switching the
 * range or a failed load leaves the rest of the dashboard alone.
 */
export function useSignInsController() {
  const range = ref<SignInRange>("7d");
  return { range, options: rangeOptions("7d", "30d"), ...useSignIns(range) };
}
