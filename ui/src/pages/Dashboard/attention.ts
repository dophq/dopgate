import type { RouteLocationRaw } from "vue-router";
import type { Attention, AttentionTotals } from "~/services/types";
import {
  formatCount,
  formatRelativeTime,
  formatTimeLeft,
} from "~/utils/format";

export interface AttentionRow {
  key: string;
  tone: "crit" | "warn";
  title: string;
  text: string;
  link: { label: string; to: RouteLocationRaw };
}

const auditLog = (query: {
  action?: string;
  ipAddress?: string;
}): AttentionRow["link"] => ({
  label: "Audit log",
  to: { name: "audit", query },
});

/**
 * The audit log takes one action. An address that tried users and admins
 * needs both, so its link filters by the address alone.
 */
function failedSignIns(accounts: number, admins: number): { action?: string } {
  if (admins === 0) return { action: "user.sign_in_failed" };
  return admins === accounts ? { action: "admin.sign_in_failed" } : {};
}

function accountsTried(accounts: number, admins: number): string {
  if (admins === 0) return formatCount(accounts, "account");
  if (admins === accounts) return formatCount(admins, "admin account");
  return `${formatCount(accounts, "account")}, ${admins.toLocaleString()} of them ${admins === 1 ? "an admin" : "admins"},`;
}

function lockedNow(accounts: number, locked: number): string {
  if (locked === 0) return "";
  if (accounts === 1) return " It's locked right now.";
  return locked === 1
    ? " One of them is locked right now."
    : ` ${locked.toLocaleString()} of them are locked right now.`;
}

function lockedAccounts(count: number, emails: string[], left: string): string {
  const [first = "It", second] = emails;
  if (count === 1) return `${first} unlocks in ${left}.`;
  const others = count - emails.length;
  const who =
    others > 0
      ? `${emails.join(", ")} and ${others.toLocaleString()} more`
      : `${first} and ${second}`;
  return `${who}. The last one unlocks in ${left}.`;
}

/** The words for one entry, and the page that helps with it. */
export function describeAttention(
  item: Attention,
  now: Date = new Date(),
): AttentionRow {
  switch (item.kind) {
    case "email_off":
      return {
        key: item.kind,
        tone: "crit",
        title: "Emails aren't going out",
        text: item.emailServer
          ? `The saved password for ${item.emailServer} can't be read. Enter it again in Settings.`
          : "No email server is set up, so codes only reach the server log.",
        link: { label: "Settings", to: { name: "settings" } },
      };
    case "address_failures":
      return {
        key: `${item.kind}:${item.address}`,
        tone: "crit",
        title: `${formatCount(item.count, "failed sign-in")} from one address`,
        text: `${item.address} tried ${accountsTried(item.accounts, item.admins)} in the last 24 hours.${lockedNow(item.accounts, item.locked)}`,
        link: auditLog({
          ...failedSignIns(item.accounts, item.admins),
          ipAddress: item.address,
        }),
      };
    case "refresh_reused": {
      const ago = formatRelativeTime(item.lastAt, now);
      const whose = item.email ? `${item.email}'s` : "the";
      return {
        key: item.kind,
        tone: "crit",
        title:
          item.count === 1
            ? "A refresh token was used twice"
            : `${item.count.toLocaleString()} refresh tokens were used twice`,
        text:
          item.count === 1
            ? `Dopgate ended ${whose} session ${ago}, in case the token was copied.`
            : `Dopgate ended those sessions, in case the tokens were copied. The last one was ${item.email ? `${whose}, ` : ""}${ago}.`,
        link: auditLog({ action: "session.refresh_reused" }),
      };
    }
    case "admin_locked":
      return {
        key: `${item.kind}:${item.email}`,
        tone: "crit",
        title: "An admin account is locked",
        text: `${item.email} had ${formatCount(item.attempts, "wrong password")} in a row. It unlocks in ${formatTimeLeft(item.unlocksAt, now)}.`,
        link: { label: "Admins", to: { name: "admins" } },
      };
    case "accounts_locked":
      return {
        key: item.kind,
        tone: "warn",
        title:
          item.count === 1
            ? "An account is locked"
            : `${item.count.toLocaleString()} accounts are locked`,
        text: lockedAccounts(
          item.count,
          item.emails,
          formatTimeLeft(item.lastUnlocksAt, now),
        ),
        link: {
          label: "Users",
          to: { name: "users", query: { status: "locked" } },
        },
      };
    case "agent_token_rejected":
      return {
        key: `${item.kind}:${item.lastFour}`,
        tone: "warn",
        title: `${item.count.toLocaleString()} tries with an agent token that doesn't work`,
        text: `It ends in ${item.lastFour}. A script may still use a token that was replaced.`,
        link: auditLog({ action: "agent.token_rejected" }),
      };
    case "provider_off":
      return {
        key: `${item.kind}:${item.id}`,
        tone: "warn",
        title: `${item.name} sign-in is off`,
        text: "Its client ID or secret changed. Test it, then turn it on again.",
        link: {
          label: "Single sign-on",
          to: { name: "sso-provider", params: { id: item.id } },
        },
      };
  }
}

const LISTED_IN_PART: {
  kind: Attention["kind"];
  total: keyof AttentionTotals;
  one: string;
  many: string;
}[] = [
  {
    kind: "address_failures",
    total: "addressFailures",
    one: "address with failed sign-ins",
    many: "addresses with failed sign-ins",
  },
  {
    kind: "admin_locked",
    total: "adminLocked",
    one: "locked admin",
    many: "locked admins",
  },
  {
    kind: "agent_token_rejected",
    total: "agentTokenRejected",
    one: "agent token that doesn't work",
    many: "agent tokens that don't work",
  },
  {
    kind: "provider_off",
    total: "providerOff",
    one: "sign-in provider that is off",
    many: "sign-in providers that are off",
  },
];

/** How many warnings there are, and a line for each kind not listed whole. */
export function countAttention(
  listed: Attention[],
  totals: AttentionTotals,
): { count: number; more: string[] } {
  const hidden = LISTED_IN_PART.map(({ kind, total, one, many }) => {
    const shown = listed.filter((item) => item.kind === kind).length;
    return { count: Math.max(0, totals[total] - shown), one, many };
  }).filter(({ count }) => count > 0);
  return {
    count: listed.length + hidden.reduce((sum, { count }) => sum + count, 0),
    more: hidden.map(
      ({ count, one, many }) =>
        `${count.toLocaleString()} more ${count === 1 ? one : many}`,
    ),
  };
}
