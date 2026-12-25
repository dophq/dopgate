<script setup lang="ts">
import ArrowLink from "~/components/app/ArrowLink.vue";
import PanelCard from "~/components/app/PanelCard.vue";
import ShareList from "~/components/app/ShareList.vue";
import SignInBars from "~/components/app/SignInBars.vue";
import { DgAlert, DgButton, DgSegment, DgSkeleton } from "~/components/ui";
import { useSignInsController } from "./SignIns.controller";

/** SignInsCard — sign-ins per day, and how people sign in. */
const { range, options, signIns, switching, loadError, reload } =
  useSignInsController();

const allActivity = { label: "All activity", to: { name: "sign-in-activity" } };
</script>

<template>
  <PanelCard title="Sign-ins" data-testid="sign-ins-card">
    <template #aside>
      <DgSegment v-model="range" :options="options" label="Range" />
      <ArrowLink class="max-sm:hidden" v-bind="allActivity" />
    </template>

    <div
      v-if="loadError"
      class="flex flex-col items-start gap-4 p-4 sm:px-5"
      data-testid="sign-ins-error">
      <DgAlert class="w-full" title="Couldn't load sign-ins">
        {{ loadError }}
      </DgAlert>
      <DgButton size="sm" @click="reload">Try again</DgButton>
    </div>

    <div v-else-if="!signIns" class="p-4 sm:px-5" aria-hidden="true">
      <DgSkeleton class="h-4 w-48" />
      <DgSkeleton class="mt-4 h-64 w-full" />
    </div>

    <p
      v-else-if="signIns.empty"
      class="px-4 py-4 text-sm text-ink-muted sm:px-5">
      No sign-ins {{ signIns.during }}.
      <template v-if="signIns.recordsStartLate">
        There are no records before that.
      </template>
    </p>

    <div
      v-else
      class="grid transition-opacity xl:grid-cols-[minmax(0,1fr)_340px]"
      :class="switching ? 'opacity-50' : ''"
      :aria-busy="switching">
      <SignInBars
        class="min-w-0 px-4 py-4 sm:px-5"
        :bars="signIns.bars"
        :signed-in="signIns.signedIn"
        :failed="signIns.failed"
        :previous="signIns.previous"
        :records-from="signIns.recordsFrom"
        :before="signIns.before"
        unit="Day" />
      <div
        class="border-t border-line-soft px-4 py-4 sm:px-5 xl:border-t-0 xl:border-l">
        <h3 class="text-sm font-normal leading-5 text-ink-muted">
          How people sign in
        </h3>
        <p
          v-if="signIns.signedIn === 0"
          class="mt-4.5 text-sm text-ink-muted"
          data-testid="sign-in-methods">
          No successful sign-ins {{ signIns.during }}.
        </p>
        <ShareList
          v-else
          class="mt-4.5 gap-6 max-sm:gap-4"
          :items="signIns.methods"
          :total="signIns.signedIn"
          data-testid="sign-in-methods" />
      </div>
    </div>

    <div class="border-t border-line-soft px-4 py-2.5 sm:hidden">
      <ArrowLink class="w-fit" v-bind="allActivity" />
    </div>
  </PanelCard>
</template>
