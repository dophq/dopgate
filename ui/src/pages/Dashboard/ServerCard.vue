<script setup lang="ts">
import { computed } from "vue";
import PanelCard from "~/components/app/PanelCard.vue";
import type { ServerDetails } from "~/services/types";
import { serverFacts } from "./facts";
import SkeletonRows from "./SkeletonRows.vue";

/** ServerCard — how this server is set up. `server` is null while loading. */
const props = defineProps<{ server: ServerDetails | null }>();

const facts = computed(() => (props.server ? serverFacts(props.server) : null));
</script>

<template>
  <PanelCard title="Server" data-testid="server-card">
    <SkeletonRows v-if="!facts" :rows="5" />
    <dl v-else class="divide-y divide-line-soft">
      <div
        v-for="fact in facts"
        :key="fact.label"
        class="flex items-start justify-between gap-3 px-4 py-2.5 text-sm leading-[22px] sm:px-5">
        <dt class="shrink-0 text-ink-muted">{{ fact.label }}</dt>
        <dd
          class="min-w-0 text-right font-medium text-ink-strong [overflow-wrap:anywhere]">
          {{ fact.value }}
        </dd>
      </div>
    </dl>
  </PanelCard>
</template>
