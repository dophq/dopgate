import type { RouteLocationRaw } from "vue-router";
import type { Attention } from "~/services/types";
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

const auditLog = (
  action: string,
  filters: { ipAddress?: string } = {},
): AttentionRow["link"] => ({
  label: "Audit log",
  to: { name: "audit", query: { action, ...filters } },
});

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
        text: "No email server is set up, so codes only reach the server log.",
        link: { label: "Settings", to: { name: "settings" } },
      };
    case "address_failures":
      return {
        key: `${item.kind}:${item.address}`,
        tone: "crit",
        title: `${formatCount(item.count, "failed sign-in")} from one address`,
        text: `${item.address} tried ${formatCount(item.accounts, "account")} in the last 24 hours.${lockedNow(item.accounts, item.locked)}`,
        link: auditLog("user.sign_in_failed", { ipAddress: item.address }),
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
        link: auditLog("session.refresh_reused"),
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
        link: auditLog("agent.token_rejected"),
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
