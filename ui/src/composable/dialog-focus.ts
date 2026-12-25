import { onBeforeUnmount, watch, type Ref } from "vue";

/**
 * Keyboard focus for an overlay (dialogs and sheets): it moves inside when
 * the overlay opens and back to where it was when it closes. When that
 * element is gone or can't take focus, such as the button of a row that was
 * just removed, the page's `main` gets it, so the next Tab starts there and
 * not at the top of the browser window.
 */
export function useDialogFocus(
  panel: Ref<HTMLElement | null>,
  visible: () => boolean,
): void {
  let opener: Element | null = null;
  let element: HTMLElement | null = null;

  function enter(): void {
    opener = document.activeElement;
    requestAnimationFrame(() => {
      if (!panel.value) return;
      element = panel.value;
      // A menu gives focus back to its button only after the item that
      // opened this overlay has left the page.
      const active = document.activeElement;
      if (!isNowhere(active, element)) opener = active;
      const wanted = element.querySelector<HTMLElement>(
        "[data-autofocus]:not([disabled])",
      );
      (wanted ?? element).focus();
    });
  }

  function leave(): void {
    const [back, closed] = [opener, element];
    // After this frame's changes: the opener may be disabled until then, or
    // on its way out. An overlay that opens in the same go moves focus first
    // or right after, and keeps it.
    requestAnimationFrame(() => {
      if (!isNowhere(document.activeElement, closed)) return;
      if (!takesFocus(back))
        document
          .querySelector<HTMLElement>("main")
          ?.focus({ preventScroll: true });
    });
  }

  if (visible()) enter();
  watch(visible, (open) => (open ? enter() : leave()));
  onBeforeUnmount(() => {
    if (visible()) leave();
  });
}

/** Focus is on nothing, or still in an overlay that is closing. */
function isNowhere(active: Element | null, overlay: Element | null): boolean {
  return (
    !active || active === document.body || overlay?.contains(active) === true
  );
}

function takesFocus(target: Element | null): boolean {
  if (!(target instanceof HTMLElement) || target === document.body)
    return false;
  target.focus();
  return document.activeElement === target;
}
