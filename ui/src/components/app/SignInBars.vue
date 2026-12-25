<script setup lang="ts">
import { computed, ref } from "vue";
import type { SignIns } from "~/services/types";
import {
  axisTop,
  recordsNote,
  standoutFailure,
  unrecordedBars,
  type ChartBar,
} from "~/utils/signIns";

/**
 * SignInBars — sign-ins over time: successful ones on top, failed ones in
 * a shorter plot below with an axis of its own, on the same days. Pointing
 * at a bar shows its numbers, and so do the arrow keys. Screen readers get
 * the same numbers as a table.
 */
const props = defineProps<{
  bars: ChartBar[];
  signedIn: number;
  failed: number;
  previous: SignIns["previous"];
  recordsFrom: string | null;
  /** What the time before is called, e.g. "the week before". */
  before: string;
  /** What one bar covers, e.g. "Day". */
  unit: string;
  /** Taller plots, for a page of its own. Phones keep the short ones. */
  tall?: boolean;
}>();

const signedInTop = computed(() =>
  axisTop(Math.max(0, ...props.bars.map((bar) => bar.signedIn))),
);
// Never under a tenth of the axis above, so a handful of failures on a
// busy server doesn't look like a burst.
const failedTop = computed(() =>
  axisTop(
    Math.max(signedInTop.value / 10, ...props.bars.map((bar) => bar.failed)),
  ),
);

const plots = computed(() => [
  {
    field: "signedIn" as const,
    label: "Signed in",
    fill: "bg-ink-muted",
    height: props.tall ? "h-33 sm:h-50" : "h-33",
    top: signedInTop.value,
    ticks: [signedInTop.value, signedInTop.value / 2, 0],
    total: props.signedIn,
    previous: props.previous?.signedIn,
  },
  {
    field: "failed" as const,
    label: "Failed",
    fill: "bg-crit",
    height: props.tall ? "h-11 sm:h-16" : "h-11",
    top: failedTop.value,
    ticks: [failedTop.value, 0],
    total: props.failed,
    previous: props.previous?.failed,
  },
]);

const standout = computed(() => standoutFailure(props.bars)?.key);
const note = computed(() => recordsNote(props.bars, props.recordsFrom));

const last = computed(() => props.bars.length - 1);
const picked = ref<number | null>(null);
const pickedBar = computed(() =>
  picked.value === null ? null : (props.bars[picked.value] ?? null),
);
const pickedText = computed(() => {
  const bar = pickedBar.value ?? props.bars[last.value];
  if (!bar) return "";
  if (!bar.recorded) return `${bar.title}: no records`;
  return `${bar.title}: ${bar.signedIn.toLocaleString()} signed in, ${bar.failed.toLocaleString()} failed`;
});

function pick(index: number): void {
  picked.value = Math.min(Math.max(index, 0), last.value);
}

function pickAt(event: PointerEvent): void {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  pick(
    Math.floor(((event.clientX - box.left) / box.width) * props.bars.length),
  );
}

// A finger lifting off also leaves, but the numbers should stay up until
// the next tap elsewhere, which takes the focus away.
function leave(event: PointerEvent): void {
  if (event.pointerType === "mouse") picked.value = null;
}

// Beside the bar, on the side with more room, and never out of the plot.
const tooltipLeft = computed(() => {
  const index = picked.value ?? 0;
  const share = 100 / props.bars.length;
  const beside =
    index >= props.bars.length / 2
      ? `${index * share}% - var(--tip) + 4px`
      : `${(index + 1) * share}% - 4px`;
  return `clamp(0px, ${beside}, 100% - var(--tip))`;
});
</script>

<template>
  <div class="relative">
    <div
      class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-sm leading-5 text-ink-muted">
      <template v-for="(plot, row) in plots" :key="plot.field">
        <p
          class="col-start-1 col-end-3 flex flex-wrap items-center gap-x-2"
          :class="row > 0 ? 'mt-5' : ''"
          :style="{ gridRow: row * 2 + 1 }"
          :data-testid="`total-${plot.field}`">
          <span class="h-2 w-2 rounded-[2px]" :class="plot.fill" />
          {{ plot.label }}
          <span class="font-medium tabular-nums text-ink-strong">
            {{ plot.total.toLocaleString() }}
          </span>
          <span v-if="plot.previous !== undefined">
            {{ plot.previous.toLocaleString() }}
            <span :class="tall ? 'max-sm:hidden' : ''">{{ before }}</span>
            <span v-if="tall" class="sm:hidden">before</span>
          </span>
        </p>

        <div
          class="col-start-1 mt-4 flex flex-col justify-between tabular-nums"
          :class="plot.height"
          :style="{ gridRow: row * 2 + 2 }"
          aria-hidden="true">
          <span
            v-for="tick in plot.ticks"
            :key="tick"
            class="flex h-0 items-center justify-end">
            {{ tick.toLocaleString() }}
          </span>
        </div>

        <div
          class="relative col-start-2 mt-4 min-w-0"
          :class="plot.height"
          :style="{ gridRow: row * 2 + 2 }"
          aria-hidden="true">
          <div class="absolute inset-0 flex">
            <span
              v-for="(bar, index) in bars"
              :key="bar.key"
              class="flex-1"
              :class="index === picked ? 'bg-raised' : ''" />
          </div>
          <div class="absolute inset-0 flex flex-col justify-between">
            <span
              v-for="tick in plot.ticks"
              :key="tick"
              class="h-px"
              :class="tick === 0 ? 'bg-line' : 'bg-line-soft'" />
          </div>
          <p
            v-if="row === 0 && note"
            class="absolute inset-y-0 left-0 flex items-center justify-center px-2 text-center text-balance"
            :style="{
              width: `${(unrecordedBars(bars) / bars.length) * 100}%`,
            }">
            {{ note }}
          </p>
          <div class="absolute inset-0 flex">
            <div
              v-for="bar in bars"
              :key="bar.key"
              class="relative flex w-0 flex-1 items-end justify-center">
              <span
                v-if="plot.field === 'failed' && bar.key === standout"
                class="absolute text-ink-strong"
                :style="{
                  bottom: `calc(${(bar.failed / plot.top) * 100}% + 2px)`,
                }">
                {{ bar.failed.toLocaleString() }}
              </span>
              <span
                v-if="bar[plot.field] > 0"
                class="min-h-0.5 w-[56%] max-w-6 rounded-t"
                :class="[plot.fill, bar.partial ? 'opacity-50' : '']"
                :style="{ height: `${(bar[plot.field] / plot.top) * 100}%` }" />
            </div>
          </div>
        </div>
      </template>

      <div class="col-start-2 row-start-5 mt-3.5 flex h-5" aria-hidden="true">
        <span
          v-for="bar in bars"
          :key="bar.key"
          class="flex w-0 flex-1 justify-center whitespace-nowrap">
          <span class="max-sm:hidden">{{ bar.label }}</span>
          <span class="sm:hidden">{{ bar.narrowLabel }}</span>
        </span>
      </div>

      <div
        role="slider"
        tabindex="0"
        :aria-label="unit"
        aria-valuemin="1"
        :aria-valuemax="bars.length"
        :aria-valuenow="(picked ?? last) + 1"
        :aria-valuetext="pickedText"
        class="relative col-start-2 row-start-2 row-end-5 mt-4 touch-pan-y outline-none"
        data-testid="chart-days"
        @pointermove="pickAt"
        @pointerdown="pickAt"
        @pointerleave="leave"
        @focus="picked ??= last"
        @blur="picked = null"
        @keydown.right.prevent="pick((picked ?? last) + 1)"
        @keydown.left.prevent="pick((picked ?? last) - 1)"
        @keydown.home.prevent="pick(0)"
        @keydown.end.prevent="pick(last)"
        @keydown.esc="picked = null">
        <div
          v-if="pickedBar"
          class="pointer-events-none absolute top-3 z-10 flex w-(--tip) flex-col gap-1 rounded-card border border-line bg-raised px-3 py-2 shadow-lg [--tip:13rem]"
          :style="{ left: tooltipLeft }"
          data-testid="chart-tooltip">
          <p class="font-medium text-ink-strong">{{ pickedBar.title }}</p>
          <p v-if="!pickedBar.recorded">No records</p>
          <template v-else>
            <p
              v-for="plot in plots"
              :key="plot.field"
              class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-[2px]" :class="plot.fill" />
              <span class="flex-1">{{ plot.label }}</span>
              <span class="font-medium tabular-nums text-ink-strong">
                {{ pickedBar[plot.field].toLocaleString() }}
              </span>
            </p>
          </template>
        </div>
      </div>
    </div>

    <!-- A table ignores the 1px height of sr-only, so a box has to clip it. -->
    <div class="sr-only">
      <table>
        <caption>
          Sign-ins
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ unit }}</th>
            <th scope="col">Signed in</th>
            <th scope="col">Failed</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="bar in bars" :key="bar.key">
            <th scope="row">{{ bar.title }}</th>
            <template v-if="bar.recorded">
              <td>{{ bar.signedIn.toLocaleString() }}</td>
              <td>{{ bar.failed.toLocaleString() }}</td>
            </template>
            <td v-else colspan="2">No records</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
