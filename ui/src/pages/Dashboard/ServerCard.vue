<script setup lang="ts">
import { computed } from "vue";
import PanelCard from "~/components/app/PanelCard.vue";
import type { ServerDetails } from "~/services/types";
import { daysSince, formatCount } from "~/utils/format";
import SkeletonRows from "./SkeletonRows.vue";

/** ServerCard — how this server is set up. `server` is null while loading. */
const props = defineProps<{ server: ServerDetails | null }>();

function keyAge(createdAt: string | null): string {
  if (!createdAt) return "None";
  const days = daysSince(createdAt);
  return days === 0 ? "New today" : `${formatCount(days, "day")} old`;
}

const facts = computed(() =>
  props.server
    ? [
        { label: "Version", value: props.server.version },
        {
          label: "Email server",
          value: props.server.emailServer ?? "Not set up",
        },
        {
          label: "Sign-up",
          value: props.server.signupOpen ? "Open" : "Closed",
        },
        {
          label: "Signing key",
          value: keyAge(props.server.signingKeyCreatedAt),
        },
        { label: "Admins", value: props.server.admins.toLocaleString() },
      ]
    : null,
);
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
