<script setup lang="ts">
import { DgAlert } from "~/components/ui";

/**
 * SsoReadiness — what the server still needs before single sign-on works:
 * a service key, an HTTPS address, or both. Shows nothing when it's ready.
 */
defineProps<{
  canStoreSecrets: boolean;
  publicUrlSecure: boolean;
}>();
</script>

<template>
  <DgAlert v-if="!canStoreSecrets" tone="warn" title="Set a service key first">
    Dopgate encrypts client secrets with
    <code class="font-mono">DOPGATE_SERVICE_KEY</code>, and this server has
    none. Set it, restart Dopgate, then come back.
  </DgAlert>
  <DgAlert
    v-if="!publicUrlSecure"
    tone="warn"
    title="Single sign-on needs HTTPS">
    Set <code class="font-mono">DOPGATE_PUBLIC_URL</code> to your https://
    address. http://localhost works for testing.
  </DgAlert>
</template>
