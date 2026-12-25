<script setup lang="ts">
import { BotIcon } from "~/assets/icons";
import ArrowLink from "~/components/app/ArrowLink.vue";
import PanelCard from "~/components/app/PanelCard.vue";
import type { IdleAgent } from "~/services/types";
import { daysSince, formatCount } from "~/utils/format";
import SkeletonRows from "./SkeletonRows.vue";

/**
 * IdleAgentsCard — agents nobody has used for a month, which may be ready
 * to delete. `agents` is null while loading.
 */
defineProps<{ agents: IdleAgent[] | null }>();
</script>

<template>
  <PanelCard title="Idle agents" data-testid="idle-agents-card">
    <template v-if="agents" #aside>
      <ArrowLink label="Agents" :to="{ name: 'agents' }" />
    </template>

    <SkeletonRows v-if="!agents" :rows="4" />
    <ul v-else-if="agents.length > 0" class="divide-y divide-line-soft">
      <li
        v-for="agent in agents"
        :key="agent.id"
        class="relative flex items-start gap-3 px-4 py-[11px] text-sm leading-[22px] transition-colors hover:bg-raised/40 sm:px-5">
        <BotIcon
          class="mt-[3px] h-4 w-4 shrink-0 text-ink"
          aria-hidden="true" />
        <RouterLink
          :to="{ name: 'agent', params: { id: agent.id } }"
          class="min-w-0 flex-1 truncate text-ink after:absolute after:inset-0"
          :title="agent.name">
          {{ agent.name }}
        </RouterLink>
        <span class="shrink-0 text-ink-muted">
          {{
            agent.lastUsedAt
              ? `${formatCount(daysSince(agent.lastUsedAt), "day")} ago`
              : "Never used"
          }}
        </span>
      </li>
    </ul>
    <p
      v-else
      class="px-4 py-[11px] text-sm leading-[22px] text-ink-muted sm:px-5">
      No agent has gone unused for 30 days.
    </p>
  </PanelCard>
</template>
