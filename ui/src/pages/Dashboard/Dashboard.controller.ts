import { computed, ref } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { useQuery } from "@pinia/colada";
import { errorMessage } from "~/services/api";
import type { Overview } from "~/services/types";
import { overviewQuery } from "~/queries/admin";
import { useWhileVisible } from "~/composable/useWhileVisible";
import { percentOf } from "~/utils/signIns";
import { countAttention, describeAttention } from "./attention";

const QUICK_START =
  "https://github.com/dophq/dopgate/blob/main/docs/guide/quick-start.md";

/** How often an open dashboard reads its numbers again. */
const REFRESH_EVERY = 60_000;

export interface Tile {
  label: string;
  /** Null while loading. */
  value: string | null;
  note: string | null;
}

export interface SetupStep {
  title: string;
  text: string;
  done: boolean;
  /** Left out of the "1 of 4 done" count. */
  optional?: boolean;
  link?:
    { label: string; to: RouteLocationRaw } | { label: string; href: string };
}

function tilesOf(overview: Overview | null): Tile[] {
  const users = overview?.users;
  const agents = overview?.agents;
  return [
    {
      label: "Users",
      value: users?.total.toLocaleString() ?? null,
      note: users
        ? `${users.new.toLocaleString()} new in the last 7 days`
        : null,
    },
    {
      label: "Active users",
      value: users?.active.toLocaleString() ?? null,
      note: users
        ? `${percentOf(users.active, users.total)} of users, last 7 days`
        : null,
    },
    {
      label: "Unverified emails",
      value: users?.unverified.toLocaleString() ?? null,
      note: users
        ? `${users.unverifiedNew.toLocaleString()} joined in the last 7 days`
        : null,
    },
    {
      label: "Agents",
      value: agents?.total.toLocaleString() ?? null,
      note: agents
        ? `${agents.used.toLocaleString()} used in the last 7 days`
        : null,
    },
  ];
}

function emailStep({ setup, server }: Overview): string {
  if (!server.emailServer)
    return "Until then, sign-up codes and password resets only go to the server log.";
  return setup.emailReady
    ? `Emails go out through ${server.emailServer}.`
    : `The saved password for ${server.emailServer} can't be read. Enter it again.`;
}

function stepsOf(overview: Overview): SetupStep[] {
  const { setup } = overview;
  return [
    {
      title: "Create the root account",
      text: setup.rootEmail ?? "",
      done: true,
    },
    {
      title: "Set up email",
      text: emailStep(overview),
      done: setup.emailReady,
      link: { label: "Settings", to: { name: "settings" } },
    },
    {
      title: "Name your app",
      text: "Your users see the name in every email.",
      done: setup.appNamed,
      link: { label: "Settings", to: { name: "settings" } },
    },
    {
      title: "Sign in your first user",
      text: "Call the API from your app, or add a user here to try it.",
      done: setup.firstSignIn,
      link: { label: "Quick start", href: QUICK_START },
    },
    {
      title: "Add an agent",
      text: "Optional. A bot or AI agent signs in with its own token.",
      done: setup.hasAgent,
      optional: true,
      link: { label: "Agents", to: { name: "agents" } },
    },
  ];
}

/**
 * Dashboard page controller: what is going on on this server, from one
 * read. Until the first user has signed in there is nothing to count, so
 * the page shows the setup steps instead of the totals. It may stay open on
 * a screen nobody touches, so it reads again every minute.
 */
export function useDashboardController() {
  const read = useQuery(overviewQuery);
  const overview = computed<Overview | null>(() => read.data.value ?? null);

  const now = ref(new Date());
  useWhileVisible(() => {
    now.value = new Date();
    void read.refresh();
  }, REFRESH_EVERY);

  const firstRun = computed(() => overview.value?.setup.firstSignIn === false);
  const subtitle = computed(() =>
    firstRun.value
      ? "No one has signed in to your app yet."
      : now.value.toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        }),
  );

  const tiles = computed(() => tilesOf(overview.value));
  const attention = computed(
    () =>
      overview.value?.attention.map((item) => describeAttention(item)) ?? null,
  );
  const attentionCount = computed(() =>
    overview.value
      ? countAttention(overview.value.attention, overview.value.attentionTotals)
      : { count: 0, more: [] },
  );
  const steps = computed(() => (overview.value ? stepsOf(overview.value) : []));
  const loadError = computed(() =>
    read.error.value && !read.isLoading.value && !read.data.value
      ? errorMessage(
          read.error.value,
          "The server returned an error. Try again, or check the server log.",
        )
      : null,
  );
  /** The numbers on screen are from before a read that failed. */
  const outdated = computed(
    () => read.error.value !== null && overview.value !== null,
  );

  return {
    overview,
    firstRun,
    subtitle,
    tiles,
    attention,
    attentionCount,
    steps,
    loadError,
    outdated,
    reload: () => read.refetch(),
  };
}
