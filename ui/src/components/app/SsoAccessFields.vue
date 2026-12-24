<script setup lang="ts">
import SwitchRow from "./SwitchRow.vue";
import { DgInput } from "~/components/ui";

/**
 * SsoAccessFields — who can sign in through a provider and what its button
 * says: the fields that the add page and the provider's page share.
 */
defineProps<{
  /** Who gets in while no domain is listed, inside a sentence. */
  anyone: string;
  /** The provider's usual button label. */
  buttonLabel: string;
}>();

const domains = defineModel<string>("domains", { required: true });
const displayName = defineModel<string>("displayName", { required: true });
const allowSignup = defineModel<boolean>("allowSignup", { required: true });
</script>

<template>
  <div
    class="grid gap-x-4 gap-y-3 border-t border-line-soft py-[18px] @lg:grid-cols-2">
    <DgInput
      v-model="domains"
      label="Allowed domains"
      autocomplete="off"
      placeholder="acme.com, acme.dev"
      :hint="`Empty lets in ${anyone}.`" />
    <DgInput
      v-model="displayName"
      label="Button label"
      autocomplete="off"
      :placeholder="buttonLabel"
      hint="The name your app shows on the button." />
  </div>
  <SwitchRow
    v-model="allowSignup"
    title="Create new accounts"
    description="When someone without an account signs in for the first time." />
</template>
