<script setup lang="ts">
import type { SsoPreset } from "~/services/types";
import { ssoGuide } from "~/utils/ssoGuides";
import SsoProviderLogo from "./SsoProviderLogo.vue";

/**
 * SsoProviderTiles — the providers to pick from. Each tile opens the add
 * page for its provider, or does nothing while the server isn't ready.
 */
defineProps<{
  presets: SsoPreset[];
  disabled?: boolean;
}>();

const TILE =
  "flex h-[72px] items-center gap-3 rounded-control border border-line px-3.5 text-sm font-semibold text-ink-strong";
</script>

<template>
  <ul
    class="grid gap-3 border-t border-line-soft pt-[18px] @md:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-5"
    data-testid="provider-tiles">
    <li v-for="preset in presets" :key="preset.id">
      <button
        v-if="disabled"
        type="button"
        disabled
        class="w-full opacity-50"
        :class="TILE">
        <SsoProviderLogo :preset="preset.id" />
        <span class="truncate">{{ ssoGuide(preset).name }}</span>
      </button>
      <RouterLink
        v-else
        :to="{ name: 'sso-new', query: { provider: preset.id } }"
        class="transition-colors hover:bg-raised"
        :class="TILE">
        <SsoProviderLogo :preset="preset.id" />
        <span class="truncate">{{ ssoGuide(preset).name }}</span>
      </RouterLink>
    </li>
  </ul>
</template>
