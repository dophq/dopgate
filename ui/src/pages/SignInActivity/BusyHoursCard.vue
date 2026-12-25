<script setup lang="ts">
import { computed, ref, useId } from "vue";
import PanelCard from "~/components/app/PanelCard.vue";
import { DgSegment, DgSkeleton } from "~/components/ui";
import { usePressOutside } from "~/composable/usePressOutside";
import {
  busiest,
  enoughTries,
  hourSpan,
  shader,
  WEEKDAYS,
  type HourCell,
  type Outcome,
} from "~/utils/busyHours";

/**
 * BusyHoursCard — sign-ins or failures by weekday and hour, darker to
 * lighter. Pointing at a square shows both numbers, and the arrow keys
 * move between squares. `cells` is null while loading.
 */
const props = defineProps<{
  cells: HourCell[] | null;
  /** The range in words, e.g. "in the last 3 months". */
  during: string;
}>();

const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: "signedIn", label: "Signed in" },
  { value: "failed", label: "Failed" },
];

const SHADES: Record<Outcome, string[]> = {
  signedIn: [
    "bg-raised",
    "bg-ink-strong/14",
    "bg-ink-strong/24",
    "bg-ink-strong/36",
    "bg-ink-strong/50",
    "bg-ink-strong",
  ],
  failed: [
    "bg-raised",
    "bg-crit/14",
    "bg-crit/30",
    "bg-crit/46",
    "bg-crit/64",
    "bg-crit",
  ],
};

const id = useId();
const outcome = ref<Outcome>("signedIn");
const picked = ref<number | null>(null);

const cells = computed(() => props.cells ?? []);
const shades = computed(() => SHADES[outcome.value]);
const squares = computed(() => {
  const shade = shader(cells.value.map((cell) => cell[outcome.value]));
  return cells.value.map((cell) => ({
    ...cell,
    shade: shade(cell[outcome.value]),
    label: `${WEEKDAYS[cell.day]}, ${hourSpan(cell.hour)}: ${cell.signedIn.toLocaleString()} signed in, ${cell.failed.toLocaleString()} failed`,
  }));
});
const rows = computed(() =>
  WEEKDAYS.map((name, day) => ({
    name,
    squares: squares.value.slice(day * 24, (day + 1) * 24),
  })),
);
const top = computed(() => busiest(cells.value, outcome.value));
const farAbove = computed(() => squares.value.some((s) => s.shade === 5));
const pickedCell = computed(() =>
  picked.value === null ? null : (cells.value[picked.value] ?? null),
);

/** Moves by hours and days, stopping at the edges of the week. */
function move(hours: number, days: number): void {
  const from = picked.value ?? 0;
  const hour = Math.min(Math.max((from % 24) + hours, 0), 23);
  const day = Math.min(Math.max(Math.floor(from / 24) + days, 0), 6);
  picked.value = day * 24 + hour;
}

function focusGrid(): void {
  picked.value ??= top.value ? top.value.day * 24 + top.value.hour : 0;
}

// A finger's events keep going to the square it first touched, so the target
// doesn't say where the finger is now.
function pickAt(event: PointerEvent): void {
  const square = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>("[data-square]");
  if (square) picked.value = Number(square.dataset.square);
}

// A finger lifting off also leaves, but the numbers should stay up until
// the next tap elsewhere.
function leave(event: PointerEvent): void {
  if (event.pointerType === "mouse") picked.value = null;
}

const grid = ref<HTMLElement | null>(null);
usePressOutside(grid, () => (picked.value = null));

// Beside the square, on the side with more room, and inside the grid.
const tooltipPlace = computed(() => {
  const cell = pickedCell.value;
  if (!cell) return {};
  const beside =
    cell.hour >= 12
      ? `${(cell.hour / 24) * 100}% - var(--tip) - 6px`
      : `${((cell.hour + 1) / 24) * 100}% + 6px`;
  return {
    left: `clamp(0px, ${beside}, 100% - var(--tip))`,
    top: `min(${(cell.day / 7) * 100}%, 100% - 5.5rem)`,
  };
});
</script>

<template>
  <PanelCard title="Busy hours" data-testid="busy-hours">
    <template #aside>
      <DgSegment v-model="outcome" :options="OUTCOMES" label="Show" />
    </template>

    <div class="px-4 py-4 text-sm leading-5 text-ink-muted sm:px-5">
      <DgSkeleton v-if="!props.cells" class="h-48 w-full" />
      <p v-else-if="!enoughTries(cells)">
        Too few sign-ins in this range to show busy hours.
      </p>
      <p v-else-if="!top">
        {{ outcome === "failed" ? "No failed sign-ins" : "No sign-ins" }}
        {{ during }}.
      </p>

      <template v-else>
        <div
          class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <p class="flex flex-wrap gap-x-2" data-testid="busiest-hour">
            {{ outcome === "failed" ? "Most failures" : "Busiest" }}
            <span class="font-medium text-ink-strong">
              <span class="max-sm:hidden">{{ WEEKDAYS[top.day] }}</span>
              <span class="sm:hidden">
                {{ WEEKDAYS[top.day]?.slice(0, 3) }}</span
              >, {{ hourSpan(top.hour) }}
            </span>
            {{ top[outcome].toLocaleString() }}
          </p>
          <div class="flex items-center gap-4" aria-hidden="true">
            <span class="flex items-center gap-1">
              Fewer
              <span
                v-for="shade in 4"
                :key="shade"
                class="h-3 w-3 rounded-[2px]"
                :class="shades[shade]" />
              More
            </span>
            <span v-if="farAbove" class="flex items-center gap-1.5">
              <span class="h-3 w-3 rounded-[2px]" :class="shades[5]" />
              Far above usual
            </span>
          </div>
        </div>

        <div
          class="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 sm:gap-x-3">
          <div class="flex flex-col gap-[3px]" aria-hidden="true">
            <span v-for="day in WEEKDAYS" :key="day" class="h-5.5 leading-5.5">
              {{ day.slice(0, 3) }}
            </span>
          </div>

          <div
            ref="grid"
            class="relative touch-pan-y"
            role="grid"
            tabindex="0"
            aria-label="Sign-ins by weekday and hour"
            :aria-activedescendant="
              picked === null ? undefined : `${id}-${picked}`
            "
            data-testid="hours-grid"
            @focus="focusGrid"
            @blur="picked = null"
            @pointermove="pickAt"
            @pointerdown="pickAt"
            @pointerleave="leave"
            @pointercancel="picked = null"
            @keydown.right.prevent="move(1, 0)"
            @keydown.left.prevent="move(-1, 0)"
            @keydown.down.prevent="move(0, 1)"
            @keydown.up.prevent="move(0, -1)"
            @keydown.esc="picked = null">
            <div
              v-for="(row, day) in rows"
              :key="row.name"
              role="row"
              class="grid grid-cols-24 gap-x-0.5 sm:gap-x-[3px]"
              :class="day < 6 ? 'pb-[3px]' : ''">
              <span
                v-for="(square, hour) in row.squares"
                :id="`${id}-${day * 24 + hour}`"
                :key="hour"
                role="gridcell"
                :aria-label="square.label"
                :data-square="day * 24 + hour"
                :data-shade="square.shade"
                class="h-5.5 rounded-[3px]"
                :class="[
                  shades[square.shade],
                  picked === day * 24 + hour
                    ? 'ring-[1.5px] ring-ink-strong'
                    : '',
                ]" />
            </div>

            <div
              v-if="pickedCell"
              class="pointer-events-none absolute z-10 flex w-(--tip) flex-col gap-1 rounded-card border border-line bg-raised px-3 py-2 shadow-lg [--tip:14rem]"
              :style="tooltipPlace"
              aria-hidden="true"
              data-testid="hours-tooltip">
              <p class="font-medium text-ink-strong">
                {{ WEEKDAYS[pickedCell.day] }}s, {{ hourSpan(pickedCell.hour) }}
              </p>
              <p
                v-for="item in OUTCOMES"
                :key="item.value"
                class="flex items-center gap-2">
                <span
                  class="h-2 w-2 rounded-[2px]"
                  :class="
                    item.value === 'failed' ? 'bg-crit' : 'bg-ink-muted'
                  " />
                <span class="flex-1">{{ item.label }}</span>
                <span class="font-medium tabular-nums text-ink-strong">
                  {{ pickedCell[item.value].toLocaleString() }}
                </span>
              </p>
            </div>
          </div>

          <div class="col-start-2 mt-1.5 grid grid-cols-8" aria-hidden="true">
            <span
              v-for="step in 8"
              :key="step"
              class="w-0 whitespace-nowrap"
              :class="step % 2 === 0 ? 'max-sm:invisible' : ''">
              {{ hourSpan((step - 1) * 3).slice(0, 5) }}
            </span>
          </div>
        </div>
      </template>
    </div>
  </PanelCard>
</template>
