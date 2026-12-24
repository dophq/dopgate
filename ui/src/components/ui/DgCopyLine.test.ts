import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import DgCopyLine from "./DgCopyLine.vue";

const CALLBACK = "https://auth.example.com/api/v1/auth/sso/callback";

let app: ReturnType<typeof createApp> | null = null;

/** happy-dom has no layout, so the test says how wide the box and text are. */
function widths(box: number, content: number): void {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(box);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(
    content,
  );
}

async function mountLine() {
  const value = ref(CALLBACK);
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () => h(DgCopyLine, { label: "Callback URL", value: value.value }),
  });
  app.mount(host);
  await nextTick();
  const box = host.querySelector<HTMLElement>('[aria-label="Callback URL"]')!;
  const bar = () => host.querySelector('[data-testid="copy-line-bar"]');
  return { value, box, bar };
}

afterEach(() => {
  app?.unmount();
  app = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("DgCopyLine", () => {
  it("shows the bar and takes focus when the value is wider than the box", async () => {
    widths(216, 412);
    const { box, bar } = await mountLine();
    expect(bar()).not.toBeNull();
    expect(box.tabIndex).toBe(0);
  });

  it("has no bar and no tab stop when the value fits", async () => {
    widths(716, 716);
    const { box, bar } = await mountLine();
    expect(bar()).toBeNull();
    expect(box.hasAttribute("tabindex")).toBe(false);
  });

  it("goes back to the start when the value changes", async () => {
    widths(216, 412);
    const { value, box } = await mountLine();
    box.scrollLeft = 120;
    value.value = "https://auth.acme.dev/api/v1/auth/sso/callback";
    await nextTick();
    expect(box.scrollLeft).toBe(0);
  });
});
