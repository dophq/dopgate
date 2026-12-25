<script setup lang="ts">
import { DgSkeleton } from "~/components/ui";
import type { Tile } from "./Dashboard.controller";

/** StatTiles — the totals at the top of the dashboard. */
defineProps<{ tiles: Tile[] }>();
</script>

<template>
  <dl class="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-5">
    <div
      v-for="tile in tiles"
      :key="tile.label"
      class="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-panel px-4 py-4 text-sm leading-[22px] sm:px-5"
      data-testid="stat-tile">
      <dt class="text-ink-muted">{{ tile.label }}</dt>
      <template v-if="tile.value !== null">
        <dd
          class="text-2xl font-semibold leading-8 tracking-[-0.01em] text-ink-strong">
          {{ tile.value }}
        </dd>
        <dd class="text-ink-muted">{{ tile.note }}</dd>
      </template>
      <template v-else>
        <DgSkeleton class="my-1.5 h-5 w-[72px]" />
        <DgSkeleton class="my-[5px] h-3 w-full max-w-36" />
      </template>
    </div>
  </dl>
</template>
