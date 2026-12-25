<script setup lang="ts">
import { computed } from "vue";
import { LogInIcon } from "~/assets/icons";
import { ssoGuide } from "~/utils/ssoGuides";

/**
 * SsoProviderLogo — the logo of a sign-in provider, or a plain sign-in
 * icon when there is none to show. The name is always written beside it,
 * so screen readers skip it.
 */
const props = defineProps<{ preset: string }>();

const logo = computed(
  () => ssoGuide({ id: props.preset, label: "", hint: "", issuer: "" }).logo,
);
</script>

<template>
  <component
    :is="logo ?? LogInIcon"
    class="h-5 w-5 shrink-0"
    :class="logo ? undefined : 'text-ink-muted'"
    aria-hidden="true" />
</template>
