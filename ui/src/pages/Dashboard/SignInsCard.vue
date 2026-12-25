<script setup lang="ts">
import PanelCard from "~/components/app/PanelCard.vue";
import ShareList from "~/components/app/ShareList.vue";
import SignInBars from "~/components/app/SignInBars.vue";
import { DgAlert, DgButton, DgSegment, DgSkeleton } from "~/components/ui";
import { useSignInsController } from "./SignIns.controller";

/** SignInsCard — sign-ins per day, and how people sign in. */
const { range, options, signIns, switching, loadError, reload } =
  useSignInsController();
</script>

<template>
  <PanelCard title="Sign-ins" data-testid="sign-ins-card">
    <template #aside>
      <DgSegment v-model="range" :options="options" label="Range" />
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
      {{ signIns.empty }}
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
        <ShareList
          class="mt-4.5 gap-6 max-sm:gap-4"
          :items="signIns.methods"
          :total="signIns.signedIn"
          data-testid="sign-in-methods" />
      </div>
    </div>
  </PanelCard>
</template>
