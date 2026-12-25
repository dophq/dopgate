<script setup lang="ts">
import { DashboardLayout } from "~/layouts";
import ArrowLink from "~/components/app/ArrowLink.vue";
import PageHeader from "~/components/app/PageHeader.vue";
import PanelCard from "~/components/app/PanelCard.vue";
import ShareList from "~/components/app/ShareList.vue";
import SignInBars from "~/components/app/SignInBars.vue";
import { DgAlert, DgButton, DgSegment, DgSkeleton } from "~/components/ui";
import BusyHoursCard from "./BusyHoursCard.vue";
import { useSignInActivityController } from "./SignInActivity.controller";

const { range, options, activity, subtitle, switching, loadError, reload } =
  useSignInActivityController();
</script>

<template>
  <DashboardLayout>
    <div class="page-width flex flex-col gap-5 py-6 lg:py-8">
      <PageHeader
        title="Sign-in activity"
        :subtitle="subtitle"
        :parent="{ label: 'Dashboard', to: { name: 'dashboard' } }">
        <template #actions>
          <DgSegment
            v-model="range"
            class="mt-9 max-sm:hidden"
            :options="options"
            label="Range" />
        </template>
      </PageHeader>
      <DgSegment
        v-model="range"
        class="sm:hidden"
        :options="options"
        label="Range"
        block />

      <div v-if="loadError" class="flex flex-col items-start gap-5">
        <DgAlert class="w-full" title="Couldn't load sign-in activity">
          {{ loadError }}
        </DgAlert>
        <DgButton size="sm" @click="reload">Try again</DgButton>
      </div>

      <div
        v-else
        class="flex flex-col gap-5 transition-opacity"
        :class="switching ? 'opacity-50' : ''"
        :aria-busy="switching || !activity">
        <PanelCard title="Sign-ins" data-testid="activity-sign-ins">
          <div v-if="!activity" class="p-4 sm:px-5" aria-hidden="true">
            <DgSkeleton class="h-4 w-48" />
            <DgSkeleton class="mt-4 h-50 w-full" />
            <DgSkeleton class="mt-5 h-4 w-40" />
            <DgSkeleton class="mt-4 h-16 w-full" />
          </div>
          <p
            v-else-if="activity.empty"
            class="px-4 py-4 text-sm text-ink-muted sm:px-5">
            No sign-ins {{ activity.during }}.
            <template v-if="activity.recordsStartLate">
              There are no records before that.
            </template>
          </p>
          <SignInBars
            v-else
            class="min-w-0 px-4 py-4 sm:px-5"
            :bars="activity.bars"
            :signed-in="activity.signedIn"
            :failed="activity.failed"
            :previous="activity.previous"
            :records-from="activity.recordsFrom"
            :before="activity.before"
            :unit="activity.unitName"
            tall />
        </PanelCard>

        <div class="grid gap-5 lg:grid-cols-2">
          <PanelCard title="How people sign in" data-testid="activity-methods">
            <div class="px-4 py-4 text-sm text-ink-muted sm:px-5">
              <div
                v-if="!activity"
                class="flex flex-col gap-9 py-2"
                aria-hidden="true">
                <DgSkeleton
                  v-for="width in ['w-44', 'w-36', 'w-28', 'w-32']"
                  :key="width"
                  class="h-3"
                  :class="width" />
              </div>
              <p v-else-if="activity.signedIn === 0">
                No successful sign-ins {{ activity.during }}.
              </p>
              <ShareList
                v-else
                class="gap-[18px]"
                :items="activity.methods"
                :total="activity.signedIn" />
            </div>
          </PanelCard>
          <PanelCard title="Why sign-ins fail" data-testid="activity-reasons">
            <template #aside>
              <ArrowLink
                label="Audit log"
                :to="{
                  name: 'audit',
                  query: { action: 'user.sign_in_failed' },
                }" />
            </template>
            <div class="px-4 py-4 text-sm text-ink-muted sm:px-5">
              <div
                v-if="!activity"
                class="flex flex-col gap-9 py-2"
                aria-hidden="true">
                <DgSkeleton
                  v-for="width in ['w-44', 'w-36', 'w-28', 'w-32']"
                  :key="width"
                  class="h-3"
                  :class="width" />
              </div>
              <p v-else-if="activity.failed === 0">
                No failed sign-ins {{ activity.during }}.
              </p>
              <template v-else>
                <ShareList
                  class="gap-[18px]"
                  tone="crit"
                  :items="activity.reasons"
                  :total="activity.failed" />
                <p class="mt-4">
                  Wrong emailed codes, emails with no account and tries on an
                  account that is turned off aren't recorded, so they aren't
                  counted.
                </p>
              </template>
            </div>
          </PanelCard>
        </div>

        <BusyHoursCard
          :cells="activity?.cells ?? null"
          :during="activity?.during ?? ''" />
      </div>
    </div>
  </DashboardLayout>
</template>
