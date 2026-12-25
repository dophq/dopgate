<script setup lang="ts">
import { DashboardLayout } from "~/layouts";
import PageHeader from "~/components/app/PageHeader.vue";
import SectionCard from "~/components/app/SectionCard.vue";
import SsoProviderLogo from "~/components/app/SsoProviderLogo.vue";
import SsoProviderTiles from "~/components/app/SsoProviderTiles.vue";
import SsoReadiness from "~/components/app/SsoReadiness.vue";
import { DgAlert, DgButton, DgSkeleton, DgStatus } from "~/components/ui";
import { ChevronRightIcon, PlusIcon } from "~/assets/icons";
import type { SsoState } from "~/utils/sso";
import { useSsoProvidersController } from "./SsoProviders.controller";

const { list, presets, rows, ready, loadError, open, add, reload } =
  useSsoProvidersController();

const STATES: Record<
  SsoState,
  { label: string; tone: "ok" | "neutral" | "warn" }
> = {
  on: { label: "On", tone: "ok" },
  off: { label: "Off", tone: "neutral" },
  untested: { label: "Needs a test", tone: "warn" },
};
</script>

<template>
  <DashboardLayout>
    <div class="page-width flex flex-col gap-5 py-6 lg:py-8">
      <PageHeader
        title="Single sign-on"
        subtitle="Let your app's users sign in with an account they already have.">
        <template v-if="rows.length > 0" #actions>
          <DgButton
            variant="primary"
            :disabled="!ready"
            data-testid="add-provider"
            @click="add">
            <PlusIcon class="h-4 w-4" aria-hidden="true" />
            Add provider
          </DgButton>
        </template>
      </PageHeader>

      <div v-if="loadError" class="flex flex-col items-start gap-3">
        <DgAlert>{{ loadError }}</DgAlert>
        <DgButton size="sm" @click="reload">Try again</DgButton>
      </div>

      <DgSkeleton
        v-else-if="!list || !presets"
        class="h-48 w-full rounded-card" />

      <template v-else>
        <SsoReadiness
          :can-store-secrets="list.canStoreSecrets"
          :public-url-secure="list.publicUrlSecure" />

        <SectionCard
          v-if="rows.length === 0"
          title="Add your first provider"
          description="Pick one to see what to create there and what to paste here.">
          <SsoProviderTiles :presets="presets" :disabled="!ready" />
        </SectionCard>

        <template v-else>
          <!-- Table from 640px -->
          <div
            class="hidden overflow-x-auto rounded-card border border-line bg-panel sm:block">
            <table
              class="min-w-full text-left text-sm"
              data-testid="providers-table">
              <thead>
                <tr class="border-b border-line-soft bg-raised/50">
                  <th class="h-11 px-4 font-medium text-ink-muted">Provider</th>
                  <th class="h-11 px-4 font-medium text-ink-muted">Status</th>
                  <th
                    class="hidden h-11 px-4 font-medium text-ink-muted lg:table-cell">
                    Who can sign in
                  </th>
                  <th
                    class="h-11 whitespace-nowrap px-4 font-medium text-ink-muted">
                    Linked accounts
                  </th>
                  <th
                    class="hidden h-11 whitespace-nowrap px-4 font-medium text-ink-muted md:table-cell">
                    Last test
                  </th>
                  <th class="h-11 w-10 px-2">
                    <span class="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in rows"
                  :key="row.provider.id"
                  class="cursor-pointer border-b border-line-soft last:border-b-0 hover:bg-raised/40 focus-visible:bg-raised/40 focus-visible:outline-none"
                  tabindex="0"
                  data-testid="provider-row"
                  @click="open(row)"
                  @keydown.enter.self="open(row)">
                  <td class="h-[52px] px-4 py-2">
                    <RouterLink
                      :to="{
                        name: 'sso-provider',
                        params: { id: row.provider.id },
                      }"
                      class="flex items-center gap-3 hover:underline"
                      @click.stop>
                      <SsoProviderLogo :preset="row.provider.preset" />
                      <span class="flex flex-col">
                        <span class="font-semibold text-ink-strong">
                          {{ row.provider.displayName }}
                        </span>
                        <span v-if="row.kind" class="text-ink-muted">
                          {{ row.kind }}
                        </span>
                      </span>
                    </RouterLink>
                  </td>
                  <td class="whitespace-nowrap px-4">
                    <DgStatus :tone="STATES[row.state].tone">
                      {{ STATES[row.state].label }}
                    </DgStatus>
                  </td>
                  <td class="hidden px-4 lg:table-cell">
                    <span
                      v-if="row.provider.allowedDomains.length > 0"
                      class="font-mono text-ink [overflow-wrap:anywhere]">
                      {{ row.provider.allowedDomains.join(", ") }}
                    </span>
                    <span v-else class="text-ink-muted">Any email</span>
                  </td>
                  <td class="px-4 text-ink">
                    {{ row.provider.linkedAccounts }}
                  </td>
                  <td
                    class="hidden whitespace-nowrap px-4 md:table-cell"
                    :class="
                      row.provider.testedAt ? 'text-ink' : 'text-ink-muted'
                    ">
                    {{ row.lastTest }}
                  </td>
                  <td class="px-2 text-right">
                    <ChevronRightIcon
                      class="inline h-4 w-4 text-ink-muted"
                      aria-hidden="true" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Cards below 640px -->
          <ul
            class="flex flex-col divide-y divide-line-soft rounded-card border border-line bg-panel sm:hidden"
            data-testid="providers-cards">
            <li v-for="row in rows" :key="row.provider.id">
              <RouterLink
                :to="{ name: 'sso-provider', params: { id: row.provider.id } }"
                class="flex items-center gap-3 px-4 py-3 text-sm hover:bg-raised/40">
                <SsoProviderLogo :preset="row.provider.preset" />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate font-semibold text-ink-strong">
                    {{ row.provider.displayName }}
                  </span>
                  <span class="truncate text-ink-muted">
                    {{ row.provider.linkedAccounts }} linked ·
                    {{ row.provider.allowedDomains.join(", ") || "any email" }}
                  </span>
                </span>
                <DgStatus :tone="STATES[row.state].tone" class="shrink-0">
                  {{ STATES[row.state].label }}
                </DgStatus>
                <ChevronRightIcon
                  class="h-4 w-4 shrink-0 text-ink-muted"
                  aria-hidden="true" />
              </RouterLink>
            </li>
          </ul>
        </template>
      </template>
    </div>
  </DashboardLayout>
</template>
