import { onBeforeUnmount, onMounted, type Ref } from "vue";

/** Calls `react` when a finger or the mouse is pressed outside `inside`. */
export function usePressOutside(
  inside: Ref<HTMLElement | null>,
  react: () => void,
): void {
  function onPointerDown({ target }: PointerEvent): void {
    if (target instanceof Node && !inside.value?.contains(target)) react();
  }
  onMounted(() => document.addEventListener("pointerdown", onPointerDown));
  onBeforeUnmount(() =>
    document.removeEventListener("pointerdown", onPointerDown),
  );
}
