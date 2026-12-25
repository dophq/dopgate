<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import DgCopyButton from "./DgCopyButton.vue";

/**
 * DgCopyLine — an ID or URL on one line with a copy button after it. A
 * value wider than the box slides sideways: drag it with the mouse, drag
 * the bar under it, swipe, scroll, or focus it and use the arrow keys. The
 * bar and the faded ends show only while part of the value is out of view.
 * The button copies the whole value wherever it has been slid to.
 */
const props = defineProps<{
  /** What the value is, such as "Callback URL". Names it and the button. */
  label: string;
  value: string;
}>();

const scroller = useTemplateRef<HTMLElement>("scroller");
const text = useTemplateRef<HTMLElement>("text");

const position = ref(0);
const visibleWidth = ref(0);
const fullWidth = ref(0);

// Browsers round scroll sizes, so a pixel either way still counts as an end.
const hidden = computed(() => fullWidth.value - visibleWidth.value);
const slides = computed(() => hidden.value > 1);
const moreBefore = computed(() => slides.value && position.value > 1);
const moreAfter = computed(
  () => slides.value && position.value < hidden.value - 1,
);
const thumb = computed(() => ({
  width: `${(visibleWidth.value / fullWidth.value) * 100}%`,
  left: `${(position.value / fullWidth.value) * 100}%`,
}));

const copyLabel = computed(
  () => `Copy ${props.label.charAt(0).toLowerCase()}${props.label.slice(1)}`,
);

function measure(): void {
  const el = scroller.value;
  if (!el) return;
  position.value = el.scrollLeft;
  visibleWidth.value = el.clientWidth;
  fullWidth.value = el.scrollWidth;
}

// The text is watched too: its width changes when the web font arrives.
let observer: ResizeObserver | null = null;
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  if (scroller.value) observer.observe(scroller.value);
  if (text.value) observer.observe(text.value);
});
onBeforeUnmount(() => observer?.disconnect());

watch(
  () => props.value,
  () => {
    if (scroller.value) scroller.value.scrollLeft = 0;
    measure();
  },
  { flush: "post" },
);

const dragging = ref(false);
let drag = { fromX: 0, fromPosition: 0, ratio: 1 };

/**
 * `ratio` is how far the value moves per pixel: the value follows the
 * pointer, and the bar moves it the other way, like a scrollbar.
 */
function startDrag(event: PointerEvent, ratio: number): void {
  const el = scroller.value;
  if (!el || !slides.value || event.button !== 0) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag = { fromX: event.clientX, fromPosition: el.scrollLeft, ratio };
  dragging.value = true;
}

/** The browser already slides the text itself for touch and pen. */
function dragText(event: PointerEvent): void {
  if (event.pointerType === "mouse") startDrag(event, -1);
}

function moveDrag(event: PointerEvent): void {
  if (!dragging.value || !scroller.value) return;
  scroller.value.scrollLeft =
    drag.fromPosition + (event.clientX - drag.fromX) * drag.ratio;
}

function endDrag(): void {
  dragging.value = false;
}

/** Without this the browser selects text during a drag and fights it. */
function keepFromSelecting(event: MouseEvent): void {
  if (!slides.value || event.button !== 0) return;
  event.preventDefault();
  scroller.value?.focus({ preventScroll: true });
}

function selectAll(): void {
  if (text.value) getSelection()?.selectAllChildren(text.value);
}
</script>

<template>
  <div
    class="flex h-10 min-w-0 overflow-hidden rounded-control border border-line-strong bg-editor">
    <div
      class="relative min-w-0 flex-1 rounded-l-control has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent">
      <div
        ref="scroller"
        role="group"
        :aria-label="label"
        :tabindex="slides ? 0 : undefined"
        class="h-full overflow-x-auto overflow-y-hidden overscroll-x-contain whitespace-nowrap font-mono text-sm leading-[38px] text-ink [scrollbar-width:none] focus-visible:outline-none [&::-webkit-scrollbar]:hidden"
        :class="
          slides ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : undefined
        "
        @scroll="measure"
        @mousedown="keepFromSelecting"
        @dblclick="selectAll"
        @pointerdown="dragText"
        @pointermove="moveDrag"
        @pointerup="endDrag"
        @pointercancel="endDrag">
        <span ref="text" class="inline-block px-3">{{ value }}</span>
      </div>
      <span
        v-if="moreBefore"
        class="pointer-events-none absolute inset-y-0 left-0 w-7 bg-linear-to-r from-editor to-transparent"
        aria-hidden="true" />
      <span
        v-if="moreAfter"
        class="pointer-events-none absolute inset-y-0 right-0 w-7 bg-linear-to-l from-editor to-transparent"
        aria-hidden="true" />
      <!-- 11px tall to be easy to grab; the bar drawn in it is 3px. -->
      <div
        v-if="slides"
        class="absolute inset-x-3 bottom-0 h-[11px] touch-none py-1"
        :class="dragging ? 'cursor-grabbing' : 'cursor-grab'"
        aria-hidden="true"
        data-testid="copy-line-bar"
        @mousedown="keepFromSelecting"
        @pointerdown="startDrag($event, fullWidth / visibleWidth)"
        @pointermove="moveDrag"
        @pointerup="endDrag"
        @pointercancel="endDrag">
        <div class="relative h-[3px] rounded-full bg-line">
          <div
            class="absolute inset-y-0 rounded-full"
            :class="dragging ? 'bg-ink' : 'bg-ink-faint'"
            :style="thumb" />
        </div>
      </div>
    </div>
    <span
      class="flex w-10 shrink-0 items-center justify-center border-l border-line">
      <DgCopyButton :value="value" :label="copyLabel" icon-only />
    </span>
  </div>
</template>
