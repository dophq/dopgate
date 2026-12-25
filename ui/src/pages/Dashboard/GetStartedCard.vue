<script setup lang="ts">
import { computed, useId } from "vue";
import { CheckIcon } from "~/assets/icons";
import ArrowLink from "~/components/app/ArrowLink.vue";
import PanelCard from "~/components/app/PanelCard.vue";
import type { SetupStep } from "./Dashboard.controller";

/** GetStartedCard — the setup steps a new server still has to go through. */
const props = defineProps<{ steps: SetupStep[] }>();

const id = useId();
const counted = computed(() => props.steps.filter((step) => !step.optional));
const done = computed(() => counted.value.filter((step) => step.done).length);
</script>

<template>
  <PanelCard title="Get started" data-testid="get-started">
    <template #aside>
      <span class="text-sm text-ink-muted">
        {{ done }} of {{ counted.length }} done
      </span>
    </template>
    <ul class="divide-y divide-line-soft">
      <li
        v-for="(step, index) in steps"
        :key="step.title"
        class="relative flex items-center gap-3 py-3.5 pl-4 pr-3 text-sm sm:pl-5 sm:pr-4"
        :class="step.done ? '' : 'transition-colors hover:bg-raised/40'"
        data-testid="setup-step">
        <span
          v-if="step.done"
          class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ok/14 text-ok">
          <CheckIcon class="h-4 w-4" aria-hidden="true" />
          <span class="sr-only">Done</span>
        </span>
        <span
          v-else
          class="h-6 w-6 shrink-0 rounded-full border-[1.5px] border-dashed border-ink-muted"
          aria-hidden="true" />
        <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p
            :id="`${id}-${index}`"
            class="font-medium leading-5"
            :class="step.done ? 'text-ink-muted' : 'text-ink-strong'">
            {{ step.title }}
          </p>
          <p class="leading-[22px] text-ink-muted">{{ step.text }}</p>
        </div>
        <ArrowLink
          v-if="step.link && !step.done"
          cover
          v-bind="step.link"
          :aria-describedby="`${id}-${index}`" />
      </li>
    </ul>
  </PanelCard>
</template>
