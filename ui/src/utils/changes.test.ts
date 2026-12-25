import { describe, expect, it } from "vitest";
import type { Change } from "~/services/types";
import { describeChange } from "./changes";

const change = (overrides: Partial<Change>): Change => ({
  id: "aud_1",
  action: "user.disabled",
  actor: "lee@acme.dev",
  subject: "pat@acme.dev",
  sections: null,
  createdAt: "2026-12-24T10:00:00Z",
  ...overrides,
});

describe("describeChange", () => {
  it.each([
    ["user.disabled", "pat@acme.dev", "turned off pat@acme.dev"],
    ["user.enabled", "pat@acme.dev", "turned pat@acme.dev back on"],
    ["agent.created", "billing-sync", "added the agent billing-sync"],
    ["sso_provider.enabled", "Google", "turned on Google sign-in"],
    ["email_template.updated", "login_code", "edited the sign-in code email"],
    ["key.rotated", null, "rotated the signing key"],
  ])("says who did %s to %s", (action, subject, deed) => {
    expect(describeChange(change({ action, subject }))).toBe(
      `lee@acme.dev ${deed}`,
    );
  });

  it.each([
    ["setup", "Setup"],
    ["cli", "The command line"],
    ["service", "Your backend"],
    [null, "Someone"],
  ])("names the actor %s as %s", (actor, name) => {
    expect(describeChange(change({ actor }))).toBe(
      `${name} turned off pat@acme.dev`,
    );
  });

  it.each([
    [["limits"], "changed the limits in Settings"],
    [
      ["smtp", "testEmail"],
      "changed the email server and the test email address in Settings",
    ],
    [["signup", "password", "limits"], "changed 3 sections of Settings"],
    [null, "changed Settings"],
  ])("names up to two settings sections: %j", (sections, deed) => {
    expect(
      describeChange(
        change({ action: "settings.updated", subject: null, sections }),
      ),
    ).toBe(`lee@acme.dev ${deed}`);
  });

  it("still reads as a sentence when the account is gone", () => {
    expect(
      describeChange(change({ action: "user.updated", subject: null })),
    ).toBe("lee@acme.dev edited a user");
  });

  it("tells an admin's own password reset from someone else's", () => {
    const reset = (actor: string) =>
      describeChange(
        change({ action: "admin.password_reset", actor, subject: "a@b.dev" }),
      );
    expect(reset("a@b.dev")).toBe("a@b.dev reset their password");
    expect(reset("cli")).toBe(
      "The command line reset the password of the admin a@b.dev",
    );
  });

  it.each([
    ["admin.email_changed", "changed their email"],
    ["admin.password_changed", "changed their password"],
    ["admin.profile_updated", "edited their profile"],
  ])("says what an admin did to their own account: %s", (action, deed) => {
    expect(describeChange(change({ action, subject: "lee@acme.dev" }))).toBe(
      `lee@acme.dev ${deed}`,
    );
  });

  it("falls back to the action's name for one it doesn't know", () => {
    expect(describeChange(change({ action: "backup.restored" }))).toContain(
      "backup.restored",
    );
  });
});
