import { computed } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { useQuery } from "@pinia/colada";
import { errorMessage } from "~/services/api";
import type { Overview } from "~/services/types";
import { overviewQuery } from "~/queries/admin";
import { describeAttention } from "./attention";

const QUICK_START =
  "https://github.com/dopbasehq/dopgate/blob/main/docs/guide/quick-start.md";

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

function share(part: number, whole: number): string {
  if (part === 0 || whole === 0) return "0%";
  const percent = Math.round((part / whole) * 100);
  return percent === 0 ? "Under 1%" : `${percent}%`;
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
        ? `${share(users.active, users.total)} of users, last 7 days`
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

function stepsOf({ setup, server }: Overview): SetupStep[] {
  return [
    {
      title: "Create the root account",
      text: setup.rootEmail ?? "",
      done: true,
    },
    {
      title: "Set up email",
      text: setup.emailReady
        ? `Emails go out through ${server.emailServer ?? "your server"}.`
        : "Until then, sign-up codes and password resets only go to the server log.",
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
 * the page shows the setup steps instead of the totals.
 */
export function useDashboardController() {
  const read = useQuery(overviewQuery);
  const overview = computed<Overview | null>(() => read.data.value ?? null);

  const firstRun = computed(() => overview.value?.setup.firstSignIn === false);
  const subtitle = computed(() =>
    firstRun.value
      ? "No one has signed in to your app yet."
      : new Date().toLocaleDateString(undefined, {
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
  const steps = computed(() => (overview.value ? stepsOf(overview.value) : []));
  const loadError = computed(() =>
    read.error.value && !read.isLoading.value && !read.data.value
      ? errorMessage(
          read.error.value,
          "The server returned an error. Try again, or check the server log.",
        )
      : null,
  );

  return {
    overview,
    firstRun,
    subtitle,
    tiles,
    attention,
    steps,
    loadError,
    reload: () => read.refetch(),
  };
}
