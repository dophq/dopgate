<script setup lang="ts">
import { percentOf, type Share } from "~/utils/signIns";

/**
 * ShareList — how a total splits up: a name, a count and a percentage per
 * row, over a bar as long as the share. The gap between rows comes from
 * the page.
 */
withDefaults(
  defineProps<{ items: Share[]; total: number; tone?: "muted" | "crit" }>(),
  { tone: "muted" },
);
</script>

<template>
  <ul class="flex flex-col">
    <li v-for="item in items" :key="item.key" class="text-sm leading-5">
      <div class="flex items-baseline gap-1.5">
        <span class="min-w-0 flex-1 break-words text-ink-strong">
          {{ item.label }}
        </span>
        <span class="tabular-nums text-ink-strong">
          {{ item.count.toLocaleString() }}
        </span>
        <span class="w-10 text-right tabular-nums text-ink-muted">
          {{ percentOf(item.count, total) }}
        </span>
      </div>
      <div class="mt-2.5 h-1 rounded-full bg-raised" aria-hidden="true">
        <div
          class="h-full min-w-1 rounded-full"
          :class="tone === 'crit' ? 'bg-crit' : 'bg-ink-muted'"
          :style="{ width: `${total ? (item.count / total) * 100 : 0}%` }" />
      </div>
    </li>
  </ul>
</template>
