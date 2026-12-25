<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";
import { ChevronRightIcon } from "~/assets/icons";

/**
 * ArrowLink — a text link with an arrow, for "go there" links in card
 * headers and rows. Pass `href` instead of `to` for another site, which
 * opens in a new tab. `cover` stretches the click area over the closest
 * positioned parent and folds the label away on phones.
 */
defineProps<{
  label: string;
  to?: RouteLocationRaw;
  href?: string;
  cover?: boolean;
}>();
</script>

<template>
  <component
    :is="to ? RouterLink : 'a'"
    v-bind="
      to ? { to } : { href, target: '_blank', rel: 'noopener noreferrer' }
    "
    class="flex shrink-0 items-center gap-1 text-sm font-medium leading-5 text-ink transition-colors hover:text-ink-strong"
    :class="cover ? 'after:absolute after:inset-0' : 'py-1'">
    <span :class="cover ? 'max-sm:sr-only' : ''">{{ label }}</span>
    <span v-if="href" class="sr-only">(opens in a new tab)</span>
    <ChevronRightIcon class="h-4 w-4 shrink-0" aria-hidden="true" />
  </component>
</template>
