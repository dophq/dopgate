import { describe, expect, it } from "vitest";
import type { Attention, AttentionTotals } from "~/services/types";
import { countAttention, describeAttention } from "./attention";

const NOW = new Date("2026-12-24T12:00:00Z");
const row = (item: Attention) => describeAttention(item, NOW);

const failures = (
  overrides: Partial<Extract<Attention, { kind: "address_failures" }>> = {},
) =>
  row({
    kind: "address_failures",
    address: "203.0.113.50",
    count: 64,
    accounts: 12,
    admins: 0,
    locked: 3,
    ...overrides,
  });

describe("describeAttention", () => {
  it.each<[Attention, unknown]>([
    [{ kind: "email_off", emailServer: null }, { name: "settings" }],
    [
      {
        kind: "address_failures",
        address: "203.0.113.50",
        count: 20,
        accounts: 1,
        admins: 0,
        locked: 0,
      },
      {
        name: "audit",
        query: { action: "user.sign_in_failed", ipAddress: "203.0.113.50" },
      },
    ],
    [
      {
        kind: "refresh_reused",
        count: 1,
        email: null,
        lastAt: "2026-12-24T10:00:00Z",
      },
      { name: "audit", query: { action: "session.refresh_reused" } },
    ],
    [
      {
        kind: "admin_locked",
        email: "lee@acme.dev",
        attempts: 5,
        unlocksAt: "2026-12-24T12:12:00Z",
      },
      { name: "admins" },
    ],
    [
      {
        kind: "accounts_locked",
        count: 1,
        emails: ["maya@acme.dev"],
        lastUnlocksAt: "2026-12-24T12:14:00Z",
      },
      { name: "users", query: { status: "locked" } },
    ],
    [
      { kind: "agent_token_rejected", count: 18, lastFour: "9F2K" },
      { name: "audit", query: { action: "agent.token_rejected" } },
    ],
    [
      { kind: "provider_off", id: "sso_1", name: "GitHub" },
      { name: "sso-provider", params: { id: "sso_1" } },
    ],
  ])("opens the page that helps with $kind", (item, to) => {
    expect(row(item).link.to).toEqual(to);
  });

  it.each([
    [12, 3, "tried 12 accounts in the last 24 hours. 3 of them are locked"],
    [12, 1, "tried 12 accounts in the last 24 hours. One of them is locked"],
    [1, 1, "tried 1 account in the last 24 hours. It's locked"],
  ])("counts %i accounts tried and %i locked", (accounts, locked, text) => {
    expect(failures({ accounts, locked }).text).toBe(
      `203.0.113.50 ${text} right now.`,
    );
  });

  it.each([
    [2, "tried 2 admin accounts in", { action: "admin.sign_in_failed" }],
    [3, "tried 3 accounts, 2 of them admins, in", {}],
  ])(
    "shows every try when 2 of %i accounts were admins",
    (accounts, text, action) => {
      const { text: said, link } = failures({ accounts, admins: 2 });
      expect(said).toContain(text);
      expect(link.to).toEqual({
        name: "audit",
        query: { ...action, ipAddress: "203.0.113.50" },
      });
    },
  );

  it.each([
    [null, "No email server is set up"],
    ["smtp.acme.dev", "The saved password for smtp.acme.dev can't be read."],
  ])("says why emails aren't going out with %s", (emailServer, text) => {
    expect(row({ kind: "email_off", emailServer }).text).toContain(text);
  });

  it("leaves locks out when no account it tried is locked", () => {
    expect(failures({ locked: 0 }).text).toBe(
      "203.0.113.50 tried 12 accounts in the last 24 hours.",
    );
  });

  it.each([
    [1, "sam@acme.dev", "Dopgate ended sam@acme.dev's session 2h ago"],
    [1, null, "Dopgate ended the session 2h ago"],
    [4, "sam@acme.dev", "The last one was sam@acme.dev's, 2h ago."],
    [4, null, "The last one was 2h ago."],
  ])("says whose session a reused token was: %i, %s", (count, email, text) => {
    const reused = row({
      kind: "refresh_reused",
      count,
      email,
      lastAt: "2026-12-24T10:00:00Z",
    });
    expect(reused.text).toContain(text);
  });

  it.each([
    [1, ["a@x.dev"], "a@x.dev unlocks in 14 minutes."],
    [
      2,
      ["a@x.dev", "b@x.dev"],
      "a@x.dev and b@x.dev. The last one unlocks in 14 minutes.",
    ],
    [
      5,
      ["a@x.dev", "b@x.dev"],
      "a@x.dev, b@x.dev and 3 more. The last one unlocks in 14 minutes.",
    ],
  ])("names the locked accounts: %i", (count, emails, text) => {
    const locked = row({
      kind: "accounts_locked",
      count,
      emails,
      lastUnlocksAt: "2026-12-24T12:14:00Z",
    });
    expect(locked.text).toBe(text);
  });

  it("says when a locked admin can try again", () => {
    const locked = row({
      kind: "admin_locked",
      email: "lee@acme.dev",
      attempts: 5,
      unlocksAt: "2026-12-24T12:12:00Z",
    });
    expect(locked.text).toBe(
      "lee@acme.dev had 5 wrong passwords in a row. It unlocks in 12 minutes.",
    );
  });
});

describe("countAttention", () => {
  const totals = (some: Partial<AttentionTotals> = {}): AttentionTotals => ({
    addressFailures: 0,
    adminLocked: 0,
    agentTokenRejected: 0,
    providerOff: 0,
    ...some,
  });
  const providers = ["GitHub", "Google", "Okta"].map((name): Attention => ({
    kind: "provider_off",
    id: name,
    name,
  }));

  it("counts what the list leaves out and names it", () => {
    expect(countAttention(providers, totals({ providerOff: 5 }))).toEqual({
      count: 5,
      more: ["2 more sign-in providers that are off"],
    });
  });

  it("adds no line for a kind that is listed whole", () => {
    const listed: Attention[] = [
      { kind: "email_off", emailServer: null },
      ...providers,
    ];
    expect(countAttention(listed, totals({ providerOff: 3 }))).toEqual({
      count: 4,
      more: [],
    });
  });
});
