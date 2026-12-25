<script setup lang="ts">
import { DashboardLayout } from "~/layouts";
import PageHeader from "~/components/app/PageHeader.vue";
import { DgAlert, DgButton } from "~/components/ui";
import AttentionCard from "./AttentionCard.vue";
import ChangesCard from "./ChangesCard.vue";
import GetStartedCard from "./GetStartedCard.vue";
import IdleAgentsCard from "./IdleAgentsCard.vue";
import ServerCard from "./ServerCard.vue";
import SignInsCard from "./SignInsCard.vue";
import StatTiles from "./StatTiles.vue";
import { useDashboardController } from "./Dashboard.controller";

const {
  overview,
  firstRun,
  subtitle,
  tiles,
  attention,
  attentionCount,
  steps,
  loadError,
  outdated,
  reload,
} = useDashboardController();
</script>

<template>
  <DashboardLayout>
    <div class="page-width flex flex-col gap-5 py-6 lg:py-8">
      <PageHeader title="Dashboard" :subtitle="subtitle" />

      <DgAlert v-if="outdated" tone="warn" title="Couldn't refresh">
        <div
          class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          These numbers may be old.
          <DgButton size="sm" @click="reload">Try again</DgButton>
        </div>
      </DgAlert>

      <div v-if="loadError" class="flex flex-col items-start gap-5">
        <DgAlert class="w-full" title="Couldn't load the dashboard">
          {{ loadError }}
        </DgAlert>
        <DgButton size="sm" @click="reload">Try again</DgButton>
      </div>

      <div
        v-else-if="overview && firstRun"
        class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div class="flex min-w-0 flex-col gap-5">
          <GetStartedCard :steps="steps" />
          <AttentionCard
            v-if="attention && attention.length > 0"
            :rows="attention"
            v-bind="attentionCount" />
          <ChangesCard :changes="overview.changes" />
        </div>
        <ServerCard :server="overview.server" />
      </div>

      <template v-else>
        <StatTiles :tiles="tiles" />
        <AttentionCard :rows="attention" v-bind="attentionCount" />
        <SignInsCard />
        <div
          class="grid gap-5 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_265px_265px]">
          <ChangesCard
            class="sm:col-span-2 xl:col-span-1"
            :changes="overview?.changes ?? null" />
          <IdleAgentsCard :agents="overview?.agents.idle ?? null" />
          <ServerCard :server="overview?.server ?? null" />
        </div>
      </template>
    </div>
  </DashboardLayout>
</template>
