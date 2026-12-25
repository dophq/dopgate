<script setup lang="ts">
import { useId } from "vue";
import { AlertTriangleIcon, CheckIcon } from "~/assets/icons";
import ArrowLink from "~/components/app/ArrowLink.vue";
import PanelCard from "~/components/app/PanelCard.vue";
import type { AttentionRow } from "./attention";
import SkeletonRows from "./SkeletonRows.vue";

/**
 * AttentionCard — what needs an admin now, each with the page that helps.
 * `rows` is null while loading.
 */
defineProps<{
  rows: AttentionRow[] | null;
  /** How many there are, with those left out of `rows`. */
  count: number;
  /** A line for each kind with more than `rows` shows. */
  more: string[];
}>();

const id = useId();
</script>

<template>
  <PanelCard title="Needs attention" data-testid="attention-card">
    <template v-if="rows && rows.length > 0" #aside>
      <span class="text-sm text-ink-muted">{{ count.toLocaleString() }}</span>
    </template>

    <SkeletonRows v-if="!rows" :rows="1" />

    <ul v-else-if="rows.length > 0" class="divide-y divide-line-soft">
      <li
        v-for="(row, index) in rows"
        :key="row.key"
        class="relative flex items-center gap-3 py-2.5 pl-4 pr-3 text-sm transition-colors hover:bg-raised/40 sm:pl-5 sm:pr-4"
        data-testid="attention-row">
        <span
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-card"
          :class="
            row.tone === 'crit'
              ? 'bg-crit/14 text-crit'
              : 'bg-warn/14 text-warn'
          ">
          <AlertTriangleIcon class="h-4 w-4" aria-hidden="true" />
        </span>
        <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p
            :id="`${id}-${index}`"
            class="font-medium leading-5 text-ink-strong">
            {{ row.title }}
          </p>
          <p class="leading-[22px] text-ink-muted">{{ row.text }}</p>
        </div>
        <ArrowLink
          cover
          :label="row.link.label"
          :to="row.link.to"
          :aria-describedby="`${id}-${index}`" />
      </li>
      <li
        v-for="line in more"
        :key="line"
        class="px-4 py-2.5 text-sm leading-[22px] text-ink-muted sm:px-5"
        data-testid="attention-more">
        {{ line }}
      </li>
    </ul>

    <div v-else class="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
      <span
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-card bg-ok/14 text-ok">
        <CheckIcon class="h-4 w-4" aria-hidden="true" />
      </span>
      <div class="min-w-0">
        <p class="font-medium leading-5 text-ink-strong">
          Nothing needs attention
        </p>
        <p class="leading-[22px] text-ink-muted">
          No locked accounts, reused refresh tokens or bursts of failed sign-ins
          in the last 24 hours.
        </p>
      </div>
    </div>
  </PanelCard>
</template>
