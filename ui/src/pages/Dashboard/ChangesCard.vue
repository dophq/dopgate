<script setup lang="ts">
import type { Component } from "vue";
import {
  BotIcon,
  HistoryIcon,
  KeyIcon,
  LogInIcon,
  MailIcon,
  ShieldIcon,
  SlidersHorizontalIcon,
  UserIcon,
} from "~/assets/icons";
import ArrowLink from "~/components/app/ArrowLink.vue";
import PanelCard from "~/components/app/PanelCard.vue";
import type { Change } from "~/services/types";
import { describeChange } from "~/utils/changes";
import { formatDateTime, formatFeedTime } from "~/utils/format";
import SkeletonRows from "./SkeletonRows.vue";

/**
 * ChangesCard — the newest changes made on the server. `changes` is null
 * while loading.
 */
defineProps<{ changes: Change[] | null }>();

/** By the part of the action before the dot. */
const ICONS: Record<string, Component> = {
  admin: ShieldIcon,
  agent: BotIcon,
  email_template: MailIcon,
  instance: ShieldIcon,
  key: KeyIcon,
  personal_token: KeyIcon,
  settings: SlidersHorizontalIcon,
  sso_identity: LogInIcon,
  sso_provider: LogInIcon,
  user: UserIcon,
};

const iconFor = (action: string): Component =>
  ICONS[action.split(".")[0] ?? ""] ?? HistoryIcon;
</script>

<template>
  <PanelCard title="Latest changes" data-testid="changes-card">
    <template v-if="changes" #aside>
      <ArrowLink label="Audit log" :to="{ name: 'audit' }" />
    </template>

    <SkeletonRows v-if="!changes" :rows="5" />
    <ul v-else-if="changes.length > 0" class="divide-y divide-line-soft">
      <li
        v-for="change in changes"
        :key="change.id"
        class="flex items-start gap-3 px-4 py-[11px] text-sm leading-[22px] sm:px-5"
        data-testid="change-row">
        <component
          :is="iconFor(change.action)"
          class="mt-[3px] h-4 w-4 shrink-0 text-ink"
          aria-hidden="true" />
        <p class="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">
          {{ describeChange(change) }}
        </p>
        <time
          class="shrink-0 text-ink-muted"
          :datetime="change.createdAt"
          :title="formatDateTime(change.createdAt)">
          {{ formatFeedTime(change.createdAt) }}
        </time>
      </li>
    </ul>
    <p
      v-else
      class="px-4 py-[11px] text-sm leading-[22px] text-ink-muted sm:px-5">
      Nothing has changed yet.
    </p>
  </PanelCard>
</template>
