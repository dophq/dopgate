<script setup lang="ts">
import { DgSkeleton } from "~/components/ui";

/** SkeletonRows — stand-ins for a card's rows while the page loads. */
defineProps<{ rows: number }>();

const WIDTHS = ["w-24", "w-32", "w-20", "w-28"];
</script>

<template>
  <div class="divide-y divide-line-soft" aria-hidden="true">
    <div
      v-for="row in rows"
      :key="row"
      class="flex h-[42px] items-center justify-between gap-3 px-4 sm:px-5">
      <DgSkeleton class="h-3" :class="WIDTHS[(row - 1) % WIDTHS.length]" />
      <DgSkeleton class="h-3 w-14" />
    </div>
  </div>
</template>
