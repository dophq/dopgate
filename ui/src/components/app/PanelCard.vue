<script setup lang="ts">
import { useId } from "vue";

/**
 * PanelCard — a card whose rows run edge to edge: a 48px title bar with an
 * optional slot on the right (`aside`), then whatever the default slot
 * holds, under a line. The heading names the card for screen readers. Use
 * SectionCard for a card of fields.
 */
defineProps<{ title: string }>();

const id = useId();
</script>

<template>
  <section
    class="flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-panel"
    :aria-labelledby="`${id}-title`">
    <header
      class="flex min-h-12 items-center gap-4 border-b border-line-soft px-4 sm:px-5">
      <h2
        :id="`${id}-title`"
        class="min-w-0 flex-1 text-sm leading-5 text-ink-strong">
        {{ title }}
      </h2>
      <slot name="aside" />
    </header>
    <slot />
  </section>
</template>
