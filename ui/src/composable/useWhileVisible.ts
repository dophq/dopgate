import { onBeforeUnmount, onMounted } from "vue";

/**
 * Calls `tick` every `delay` ms while the page is visible, and once when it
 * comes back after being hidden.
 */
export function useWhileVisible(tick: () => void, delay: number): void {
  let timer: ReturnType<typeof setInterval> | undefined;

  function start(): void {
    clearInterval(timer);
    timer = document.hidden ? undefined : setInterval(tick, delay);
  }
  function onVisibilityChange(): void {
    if (!document.hidden) tick();
    start();
  }

  onMounted(() => {
    start();
    document.addEventListener("visibilitychange", onVisibilityChange);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  });
}
