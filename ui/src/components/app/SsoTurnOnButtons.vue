<script setup lang="ts">
import { DgButton } from "~/components/ui";

/** SsoTurnOnButtons — what to do with a provider that is off and tested. */
defineProps<{
  /** The action running now, if any. */
  busy: string | null;
  disabled: boolean;
}>();

const emit = defineEmits<{ test: []; "turn-on": [] }>();
</script>

<template>
  <div class="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
    <DgButton
      variant="ghost"
      :disabled="disabled"
      :loading="busy === 'test'"
      @click="emit('test')">
      Test again
    </DgButton>
    <DgButton
      variant="primary"
      :disabled="disabled"
      :loading="busy === 'enable'"
      @click="emit('turn-on')">
      Turn on
    </DgButton>
  </div>
</template>
