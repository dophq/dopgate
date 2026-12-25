import { describe, expect, it } from "vitest";
import { overviewFixture } from "~/tests/fixtures";
import type { ServerDetails } from "~/services/types";
import { lastUsed, serverFacts } from "./facts";

const NOW = new Date("2026-12-25T12:00:00Z");

function fact(label: string, server: Partial<ServerDetails>) {
  const facts = serverFacts({ ...overviewFixture().server, ...server }, NOW);
  return facts.find((item) => item.label === label)?.value;
}

describe("serverFacts", () => {
  it.each([
    ["2026-12-25T10:00:00Z", "New today"],
    ["2026-11-12T10:00:00Z", "43 days old"],
    [null, "None"],
  ])("gives the age of a signing key from %s", (signingKeyCreatedAt, age) => {
    expect(fact("Signing key", { signingKeyCreatedAt })).toBe(age);
  });

  it.each([
    [true, "Open"],
    [false, "Closed"],
  ])("with sign-up open %s says %s", (signupOpen, text) => {
    expect(fact("Sign-up", { signupOpen })).toBe(text);
  });

  it.each([
    ["smtp.acme.dev", "smtp.acme.dev"],
    [null, "Not set up"],
  ])("with the email server %s says %s", (emailServer, text) => {
    expect(fact("Email server", { emailServer })).toBe(text);
  });
});

describe("lastUsed", () => {
  it.each([
    ["2026-11-20T12:00:00Z", "35 days ago"],
    [null, "Never used"],
  ])("for an agent last used %s says %s", (lastUsedAt, text) => {
    expect(lastUsed({ id: "agt_1", name: "bot", lastUsedAt }, NOW)).toBe(text);
  });
});
