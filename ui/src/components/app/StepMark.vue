<script setup lang="ts">
import { CheckIcon } from "~/assets/icons";

/**
 * StepMark — the round mark before a step: a tick when it's done, its
 * number on white when it's next, its number in outline when it's later.
 */
defineProps<{
  number: number;
  state: "done" | "next" | "later";
}>();
</script>

<template>
  <span
    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
    :class="{
      'bg-ok/20 text-ok': state === 'done',
      'bg-ink-strong text-canvas': state === 'next',
      'border border-line-strong text-ink-muted': state === 'later',
    }">
    <template v-if="state === 'done'">
      <CheckIcon class="h-3.5 w-3.5" aria-hidden="true" />
      <span class="sr-only">Done</span>
    </template>
    <template v-else>{{ number }}</template>
  </span>
</template>
