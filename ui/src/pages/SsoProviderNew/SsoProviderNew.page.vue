<script setup lang="ts">
import { computed } from "vue";
import { DashboardLayout } from "~/layouts";
import PageHeader from "~/components/app/PageHeader.vue";
import SectionCard from "~/components/app/SectionCard.vue";
import SsoProviderLogo from "~/components/app/SsoProviderLogo.vue";
import SsoProviderTiles from "~/components/app/SsoProviderTiles.vue";
import SsoReadiness from "~/components/app/SsoReadiness.vue";
import StepMark from "~/components/app/StepMark.vue";
import SwitchRow from "~/components/app/SwitchRow.vue";
import {
  DgAlert,
  DgButton,
  DgCopyLine,
  DgInput,
  DgSkeleton,
} from "~/components/ui";
import { ExternalLinkIcon } from "~/assets/icons";
import { useSsoProviderNewController } from "./SsoProviderNew.controller";

const {
  list,
  presets,
  loadError,
  ready,
  preset,
  guide,
  asksIssuer,
  draft,
  errors,
  formError,
  busy,
  save,
  cancel,
  reload,
} = useSsoProviderNewController();

const title = computed(() => {
  if (!guide.value) return "Add provider";
  return guide.value.vendor === "your provider"
    ? "Add another provider"
    : `Add ${guide.value.name}`;
});
const subtitle = computed(() =>
  guide.value
    ? `Keep this page open while you work in ${guide.value.place}.`
    : "Pick one to see what to create there and what to paste here.",
);
const afterSaving = computed(() => [
  `You sign in at ${guide.value?.vendor} once, as a test.`,
  "You come back to Dopgate and see if it worked.",
  `You turn ${draft.displayName.trim() || guide.value?.name} on. Until then, your users can't use it.`,
]);

const letter = (index: number) => `${String.fromCharCode(97 + index)}.`;
</script>

<template>
  <DashboardLayout>
    <div class="page-width flex flex-col gap-5 py-6 lg:py-8">
      <PageHeader
        :title="title"
        :subtitle="subtitle"
        :trail="[{ label: 'Single sign-on', to: { name: 'sso' } }]" />

      <div v-if="loadError" class="flex flex-col items-start gap-3">
        <DgAlert>{{ loadError }}</DgAlert>
        <DgButton size="sm" @click="reload">Try again</DgButton>
      </div>

      <DgSkeleton
        v-else-if="!list || !presets"
        class="h-48 w-full rounded-card" />

      <template v-else-if="!preset || !guide">
        <SsoReadiness
          :can-store-secrets="list.canStoreSecrets"
          :public-url-secure="list.publicUrlSecure" />
        <SectionCard title="Pick a provider">
          <SsoProviderTiles :presets="presets" :disabled="!ready" />
        </SectionCard>
      </template>

      <div
        v-else
        class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <form
          class="flex min-w-0 flex-col gap-5"
          novalidate
          data-testid="provider-form"
          @submit.prevent="save(true)">
          <div
            class="flex items-center gap-3 rounded-card border border-line bg-panel px-4 py-3 sm:px-5">
            <StepMark :number="1" state="done" />
            <SsoProviderLogo :preset="preset.id" />
            <span
              class="min-w-0 flex-1 truncate text-sm font-semibold text-ink-strong">
              {{ guide.name }}
            </span>
            <RouterLink
              :to="{ name: 'sso-new' }"
              class="rounded-control px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-raised hover:text-ink-strong">
              Change
            </RouterLink>
          </div>

          <SectionCard :title="guide.title">
            <template #leading><StepMark :number="2" state="next" /></template>
            <template v-if="guide.link" #action>
              <a
                :href="guide.link.url"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-8 items-center gap-1.5 rounded-control bg-raised px-3 text-xs font-semibold text-ink-strong transition-colors hover:bg-line">
                <ExternalLinkIcon class="h-3.5 w-3.5" aria-hidden="true" />
                <span class="hidden @lg:inline">{{ guide.link.label }}</span>
                <span class="@lg:hidden">Open</span>
              </a>
            </template>
            <ol
              class="flex flex-col gap-3 border-t border-line-soft pt-[18px] text-sm text-ink">
              <li
                v-for="(step, index) in [...guide.steps, guide.callbackStep]"
                :key="step"
                class="flex gap-2.5">
                <span class="w-3.5 shrink-0 text-ink-muted">
                  {{ letter(index) }}
                </span>
                <span class="min-w-0">{{ step }}</span>
              </li>
            </ol>
            <DgCopyLine
              class="mt-3"
              label="Callback URL"
              :value="list.callbackUrl" />
          </SectionCard>

          <SectionCard
            title="Paste the details here"
            :description="guide.detailsNote">
            <template #leading><StepMark :number="3" state="next" /></template>
            <div
              class="flex flex-col gap-3 border-t border-line-soft pt-[18px]">
              <DgInput
                v-if="asksIssuer"
                v-model="draft.issuer"
                label="Issuer URL"
                type="url"
                autocomplete="off"
                :placeholder="preset.issuer"
                :hint="guide.issuerHint"
                :error="errors.issuer" />
              <DgInput
                v-model="draft.clientId"
                label="Client ID"
                autocomplete="off"
                :error="errors.clientId" />
              <DgInput
                v-model="draft.clientSecret"
                label="Client secret"
                type="password"
                autocomplete="new-password"
                hint="Stored encrypted. Dopgate never shows it again."
                :error="errors.clientSecret" />
            </div>
          </SectionCard>

          <SectionCard
            title="Who can sign in"
            description="These defaults work for most apps. You can change them any time.">
            <template #leading><StepMark :number="4" state="next" /></template>
            <div
              class="grid gap-x-4 gap-y-3 border-t border-line-soft py-[18px] @lg:grid-cols-2">
              <DgInput
                v-model="draft.domains"
                label="Allowed domains"
                autocomplete="off"
                placeholder="acme.com, acme.dev"
                :hint="`Empty lets in ${guide.anyone}.`" />
              <DgInput
                v-model="draft.displayName"
                label="Button label"
                autocomplete="off"
                :placeholder="preset.buttonLabel"
                hint="The name your app shows on the button." />
            </div>
            <SwitchRow
              v-model="draft.allowSignup"
              title="Create new accounts"
              description="When someone without an account signs in for the first time." />
          </SectionCard>

          <DgAlert v-if="formError">{{ formError }}</DgAlert>

          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <DgButton variant="ghost" :disabled="busy !== null" @click="cancel">
              Cancel
            </DgButton>
            <DgButton
              :disabled="busy !== null"
              :loading="busy === 'save'"
              @click="save(false)">
              Save without testing
            </DgButton>
            <DgButton
              type="submit"
              variant="primary"
              :disabled="busy !== null"
              :loading="busy === 'test'">
              Save and test sign-in
            </DgButton>
          </div>
        </form>

        <SectionCard title="After you save">
          <ol class="flex flex-col gap-3.5 pb-1 text-sm text-ink-muted">
            <li
              v-for="(step, index) in afterSaving"
              :key="index"
              class="flex gap-2.5">
              <StepMark :number="index + 1" state="later" />
              <span class="min-w-0 pt-0.5 [overflow-wrap:anywhere]">
                {{ step }}
              </span>
            </li>
          </ol>
        </SectionCard>
      </div>
    </div>
  </DashboardLayout>
</template>
