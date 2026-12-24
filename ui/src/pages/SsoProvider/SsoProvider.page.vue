<script setup lang="ts">
import { computed } from "vue";
import { DashboardLayout } from "~/layouts";
import FactList from "~/components/app/FactList.vue";
import PageHeader from "~/components/app/PageHeader.vue";
import SaveFooter from "~/components/app/SaveFooter.vue";
import SectionCard from "~/components/app/SectionCard.vue";
import SsoProviderLogo from "~/components/app/SsoProviderLogo.vue";
import SsoReadiness from "~/components/app/SsoReadiness.vue";
import StepMark from "~/components/app/StepMark.vue";
import SwitchRow from "~/components/app/SwitchRow.vue";
import {
  DgAlert,
  DgButton,
  DgConfirmDialog,
  DgCopyLine,
  DgInput,
  DgMenu,
  DgMenuItem,
  DgSkeleton,
  DgStatus,
} from "~/components/ui";
import { LockIcon, MoreHorizontalIcon, TrashIcon } from "~/assets/icons";
import { formatDate, formatRelativeTime } from "~/utils/format";
import { useSsoProviderController } from "./SsoProvider.controller";

const {
  list,
  provider,
  loadError,
  missing,
  preset,
  guide,
  asksIssuer,
  state,
  justTested,
  failure,
  domains,
  displayName,
  allowSignup,
  issuer,
  clientId,
  clientSecret,
  accessDirty,
  connectionDirty,
  busy,
  notice,
  error,
  saved,
  accessError,
  issuerError,
  clientIdError,
  connectionError,
  blocked,
  test,
  turnOn,
  saveAccess,
  discardAccess,
  disconnects,
  saveConnection,
  discardConnection,
  confirming,
  confirmError,
  ask,
  cancelConfirm,
  confirm,
  startUrl,
  facts,
  reload,
} = useSsoProviderController();

const name = computed(() => provider.value?.displayName ?? "");

const status = computed(() => {
  switch (state.value) {
    case "on":
      return { tone: "ok" as const, text: "On" };
    case "off":
      return { tone: "neutral" as const, text: "Off, ready to turn on" };
    default:
      return { tone: "warn" as const, text: "Off, needs a test" };
  }
});

const steps = computed(() => {
  const passed = state.value === "off";
  let testNote = `Sign in at ${guide.value?.vendor} once.`;
  if (passed && provider.value?.testedAt)
    testNote = `Worked ${formatRelativeTime(provider.value.testedAt)}.`;
  else if (failure.value) testNote = "Didn't work just now.";
  return [
    {
      title: "Details saved",
      note: "Secret stored encrypted.",
      state: "done" as const,
    },
    {
      title: "Test sign-in",
      note: testNote,
      state: passed ? ("done" as const) : ("next" as const),
    },
    {
      title: "Turn on",
      note: "Your users can start using it.",
      state: passed ? ("next" as const) : ("later" as const),
    },
  ];
});

const testLabel = computed(() =>
  failure.value || state.value === "off" ? "Test again" : "Test sign-in",
);

const accounts = (count: number) =>
  `${count} ${count === 1 ? "account" : "accounts"}`;
const linkedAccounts = (count: number) =>
  `${count} linked ${count === 1 ? "account" : "accounts"}`;

const confirmCopy = computed(() => {
  const linked = provider.value?.linkedAccounts ?? 0;
  const stay =
    linked > 0
      ? `The ${linkedAccounts(linked)} ${linked === 1 ? "stays" : "stay"} linked`
      : null;
  if (confirming.value === "remove")
    return {
      title: `Remove ${name.value}?`,
      description:
        linked > 0
          ? `This disconnects ${accounts(linked)}. The accounts stay, and people can still sign in with a password or an emailed code.`
          : "No accounts are linked to it. This can't be undone.",
      confirmLabel: "Remove provider",
      confirmWord: name.value,
    };
  if (confirming.value === "connection" && disconnects.value > 0) {
    const cut = `disconnects its ${linkedAccounts(disconnects.value)}. The accounts stay.`;
    return {
      title: "Save the new issuer?",
      description: provider.value?.enabled
        ? `This turns ${name.value} off until a new test passes and ${cut}`
        : `This ${cut}`,
      confirmLabel: "Save and disconnect",
      confirmWord: undefined,
    };
  }
  if (confirming.value === "connection")
    return {
      title: `Save and turn ${name.value} off?`,
      description: [
        `People can't sign in with ${name.value} until a new test passes.`,
        stay ? `${stay}.` : "",
      ]
        .join(" ")
        .trim(),
      confirmLabel: "Save and turn off",
      confirmWord: undefined,
    };
  return {
    title: `Turn ${name.value} off?`,
    description: [
      `People can't sign in with ${name.value} until you turn it back on.`,
      stay
        ? `${stay}, and you won't need a new test.`
        : "You won't need a new test.",
    ].join(" "),
    confirmLabel: "Turn off",
    confirmWord: undefined,
  };
});
</script>

<template>
  <DashboardLayout>
    <div class="page-width flex flex-col gap-5 py-6 lg:py-8">
      <div v-if="loadError" class="flex flex-col items-start gap-3">
        <DgAlert>{{ loadError }}</DgAlert>
        <DgButton size="sm" @click="reload">Try again</DgButton>
      </div>

      <div
        v-else-if="missing"
        class="flex flex-col items-start gap-3"
        data-testid="provider-missing">
        <h1 class="text-lg font-semibold text-ink-strong">
          This provider doesn't exist any more
        </h1>
        <RouterLink
          :to="{ name: 'sso' }"
          class="text-sm text-accent-strong underline underline-offset-4">
          Back to single sign-on
        </RouterLink>
      </div>

      <div
        v-else-if="!list || !provider || !preset || !guide"
        class="flex flex-col gap-3">
        <DgSkeleton class="h-8 w-72 rounded-control" />
        <DgSkeleton class="h-40 w-full rounded-card" />
      </div>

      <template v-else>
        <PageHeader
          :title="provider.displayName"
          :trail="[{ label: 'Single sign-on', to: { name: 'sso' } }]">
          <template #leading>
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-raised">
              <SsoProviderLogo :preset="provider.preset" />
            </span>
          </template>
          <template #meta>
            <DgStatus
              class="mt-2"
              :tone="status.tone"
              data-testid="provider-status">
              {{ status.text }}
            </DgStatus>
          </template>
          <template #actions>
            <DgButton
              v-if="state === 'on' && !failure"
              :disabled="busy !== null || blocked !== null"
              :loading="busy === 'test'"
              :title="blocked ?? undefined"
              @click="test">
              Test sign-in
            </DgButton>
            <DgMenu label="Provider actions">
              <template #trigger="{ toggle, attrs }">
                <DgButton
                  v-bind="attrs"
                  data-testid="provider-actions"
                  @click="toggle">
                  <MoreHorizontalIcon class="h-4 w-4" aria-hidden="true" />
                  Actions
                </DgButton>
              </template>
              <template v-if="state === 'on'">
                <DgMenuItem :disabled="busy !== null" @select="ask('disable')">
                  <template #icon><LockIcon class="h-4 w-4" /></template>
                  Turn off
                </DgMenuItem>
                <div class="my-0.5 h-px bg-line-soft" role="separator" />
              </template>
              <DgMenuItem
                tone="danger"
                :disabled="busy !== null"
                @select="ask('remove')">
                <template #icon><TrashIcon class="h-4 w-4" /></template>
                Remove provider
              </DgMenuItem>
            </DgMenu>
          </template>
        </PageHeader>

        <DgAlert v-if="notice" tone="success">{{ notice }}</DgAlert>
        <DgAlert v-if="state === 'on' && justTested" tone="success">
          The test worked. You signed in as {{ provider.testedEmail }}.
        </DgAlert>
        <DgAlert v-if="error">{{ error }}</DgAlert>
        <SsoReadiness
          :can-store-secrets="list.canStoreSecrets"
          :public-url-secure="list.publicUrlSecure" />
        <DgAlert
          v-if="list.canStoreSecrets && !provider.secretReadable"
          tone="warn"
          title="Enter the client secret again">
          <code class="font-mono">DOPGATE_SERVICE_KEY</code> was removed or
          changed, so nobody can sign in with {{ provider.displayName }}. Paste
          the secret under Connection, then test again.
        </DgAlert>

        <div
          class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
          <div class="flex min-w-0 flex-col gap-5">
            <!-- On -->
            <template v-if="state === 'on'">
              <section
                v-if="failure"
                class="flex flex-col gap-4 rounded-card border border-line bg-panel p-4 sm:p-5"
                aria-label="Last test"
                data-testid="failed-test">
                <DgAlert :title="failure.title">{{ failure.text }}</DgAlert>
                <div class="flex flex-wrap items-center gap-3">
                  <p class="min-w-0 flex-1 basis-64 text-sm text-ink-muted">
                    {{ provider.displayName }} is still on.
                    <template v-if="provider.testedAt">
                      Its last passed test was on
                      {{ formatDate(provider.testedAt) }}.
                    </template>
                  </p>
                  <DgButton
                    :disabled="busy !== null || blocked !== null"
                    :loading="busy === 'test'"
                    @click="test">
                    Test again
                  </DgButton>
                </div>
              </section>

              <SectionCard title="Show the button in your app">
                <template #description>
                  Send people to this address, and add
                  <code class="font-mono text-ink">?redirectUrl=</code> with the
                  page they should come back to.
                </template>
                <div class="border-t border-line-soft pt-[18px]">
                  <DgCopyLine label="Start URL" :value="startUrl" />
                  <p class="mt-2.5 text-sm text-ink-muted">
                    That page's origin has to be in
                    <code class="font-mono">DOPGATE_ALLOWED_ORIGINS</code>.
                  </p>
                </div>
              </SectionCard>
            </template>

            <!-- Off, tested before -->
            <section
              v-else-if="state === 'off' && !justTested"
              class="flex flex-col gap-4 rounded-card border border-line bg-panel p-4 sm:p-5"
              :aria-label="`${provider.displayName} is off`"
              data-testid="provider-off">
              <DgAlert v-if="failure" :title="failure.title">
                {{ failure.text }}
              </DgAlert>
              <div class="flex flex-wrap items-center gap-3">
                <div class="min-w-0 flex-1 basis-64">
                  <h2 class="text-[15px] text-ink-strong">
                    {{ provider.displayName }} is off
                  </h2>
                  <p class="mt-0.5 text-sm text-ink-muted">
                    Its test passed on
                    {{ formatDate(provider.testedAt ?? "") }} as
                    {{ provider.testedEmail }}, so you can turn it on.
                  </p>
                </div>
                <DgButton
                  variant="ghost"
                  :disabled="busy !== null || blocked !== null"
                  :loading="busy === 'test'"
                  @click="test">
                  Test again
                </DgButton>
                <DgButton
                  variant="primary"
                  :disabled="busy !== null || blocked !== null"
                  :loading="busy === 'enable'"
                  @click="turnOn">
                  Turn on
                </DgButton>
              </div>
              <p v-if="blocked" class="text-sm text-ink-muted">{{ blocked }}</p>
            </section>

            <!-- New, or its details changed -->
            <SectionCard v-else title="Finish setting up">
              <ol
                class="grid gap-4 border-t border-line-soft py-[18px] @xl:grid-cols-3"
                data-testid="setup-steps">
                <li
                  v-for="(step, index) in steps"
                  :key="step.title"
                  class="flex gap-2.5 text-sm"
                  :aria-current="step.state === 'next' ? 'step' : undefined">
                  <StepMark :number="index + 1" :state="step.state" />
                  <span class="flex min-w-0 flex-col pt-0.5">
                    <span
                      class="font-semibold"
                      :class="
                        step.state === 'later'
                          ? 'text-ink-muted'
                          : 'text-ink-strong'
                      ">
                      {{ step.title }}
                    </span>
                    <span class="text-ink-muted">{{ step.note }}</span>
                  </span>
                </li>
              </ol>
              <DgAlert v-if="failure" class="mb-[18px]" :title="failure.title">
                {{ failure.text }}
              </DgAlert>
              <div
                class="flex flex-col gap-3 border-t border-line-soft pt-4 sm:flex-row sm:items-center">
                <template v-if="state === 'off'">
                  <p
                    class="min-w-0 flex-1 text-sm text-ink-muted [overflow-wrap:anywhere]">
                    {{
                      blocked ??
                      `You signed in as ${provider.testedEmail}. Turn ${provider.displayName} on when you're ready.`
                    }}
                  </p>
                  <div class="flex flex-col-reverse gap-2 sm:flex-row">
                    <DgButton
                      variant="ghost"
                      :disabled="busy !== null || blocked !== null"
                      :loading="busy === 'test'"
                      @click="test">
                      Test again
                    </DgButton>
                    <DgButton
                      variant="primary"
                      :disabled="busy !== null || blocked !== null"
                      :loading="busy === 'enable'"
                      @click="turnOn">
                      Turn on
                    </DgButton>
                  </div>
                </template>
                <template v-else>
                  <p class="min-w-0 flex-1 text-sm text-ink-muted">
                    {{
                      blocked ??
                      `You'll go to ${guide.vendor} and come back here. The test makes no account.`
                    }}
                  </p>
                  <DgButton
                    variant="primary"
                    :disabled="busy !== null || blocked !== null"
                    :loading="busy === 'test'"
                    @click="test">
                    {{ testLabel }}
                  </DgButton>
                </template>
              </div>
              <template v-if="state === 'untested'">
                <p class="mb-2 mt-3 text-sm text-ink-muted">
                  If {{ guide.vendor }} shows an error about the redirect
                  address, make sure it has exactly this one:
                </p>
                <DgCopyLine
                  label="Redirect address"
                  :value="list.callbackUrl" />
              </template>
            </SectionCard>

            <SectionCard
              title="Who can sign in"
              as="form"
              @submit.prevent="saveAccess">
              <div
                class="grid gap-x-4 gap-y-3 border-t border-line-soft py-[18px] @lg:grid-cols-2">
                <DgInput
                  v-model="domains"
                  label="Allowed domains"
                  autocomplete="off"
                  placeholder="acme.com, acme.dev"
                  :hint="`Empty lets in ${guide.anyone}.`" />
                <DgInput
                  v-model="displayName"
                  label="Button label"
                  autocomplete="off"
                  :placeholder="preset.buttonLabel"
                  hint="The name your app shows on the button." />
              </div>
              <SwitchRow
                v-model="allowSignup"
                title="Create new accounts"
                description="When someone without an account signs in for the first time." />
              <DgAlert v-if="accessError" class="mb-4">{{
                accessError
              }}</DgAlert>
              <template #footer>
                <SaveFooter
                  :dirty="accessDirty"
                  :saving="busy === 'access'"
                  :saved="saved === 'access'"
                  @discard="discardAccess" />
              </template>
            </SectionCard>

            <SectionCard
              title="Connection"
              as="form"
              @submit.prevent="saveConnection">
              <div
                class="flex flex-col gap-3 border-t border-line-soft py-[18px]">
                <DgInput
                  v-if="asksIssuer"
                  v-model="issuer"
                  label="Issuer URL"
                  type="url"
                  autocomplete="off"
                  :placeholder="preset.issuer"
                  :hint="guide.issuerHint"
                  :error="issuerError" />
                <DgInput
                  v-model="clientId"
                  label="Client ID"
                  autocomplete="off"
                  :hint="guide.clientIdHint"
                  :error="clientIdError" />
                <DgInput
                  v-model="clientSecret"
                  label="New client secret"
                  type="password"
                  autocomplete="new-password"
                  placeholder="Leave empty to keep the saved secret"
                  hint="Only needed to replace the saved one." />
                <DgAlert v-if="connectionError">{{ connectionError }}</DgAlert>
              </div>
              <template #footer>
                <SaveFooter
                  :dirty="connectionDirty"
                  :saving="busy === 'connection'"
                  :saved="saved === 'connection'"
                  :note="
                    state === 'on'
                      ? `Saving a change here turns ${provider.displayName} off until a new test passes.`
                      : 'After a change here, run the test again.'
                  "
                  @discard="discardConnection" />
              </template>
            </SectionCard>
          </div>

          <FactList :facts="facts" data-testid="provider-facts" />
        </div>
      </template>
    </div>

    <DgConfirmDialog
      :open="confirming !== null"
      :title="confirmCopy.title"
      :description="confirmCopy.description"
      :confirm-label="confirmCopy.confirmLabel"
      :confirm-word="confirmCopy.confirmWord"
      :loading="busy !== null"
      :error="confirmError"
      @confirm="confirm"
      @close="cancelConfirm" />
  </DashboardLayout>
</template>
