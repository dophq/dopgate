import type { Change } from "~/services/types";

/** What the server calls an actor that isn't a person. */
const ACTORS: Record<string, string> = {
  service: "Your backend",
  setup: "Setup",
  cli: "The command line",
};

const SETTINGS_SECTIONS: Record<string, string> = {
  signup: "sign-up",
  password: "the password rules",
  limits: "the limits",
  tokens: "session lengths",
  selfService: "personal tokens and agents",
  branding: "the branding",
  smtp: "the email server",
  testEmail: "the test email address",
};

const TEMPLATES: Record<string, string> = {
  verify_email: "verification",
  login_code: "sign-in code",
  password_reset: "password reset",
  email_change: "email change",
  email_changed: "email changed",
  password_changed: "password changed",
};

function settingsChange(sections: string[] | null): string {
  const names = (sections ?? []).map((name) => SETTINGS_SECTIONS[name] ?? name);
  if (names.length === 0) return "changed Settings";
  if (names.length > 2) return `changed ${names.length} sections of Settings`;
  return `changed ${names.join(" and ")} in Settings`;
}

/** What was done, as the rest of a sentence that starts with who did it. */
function deed({ action, actor, subject, sections }: Change): string {
  const user = subject ?? "a user";
  const admin = subject ? `the admin ${subject}` : "an admin";
  const agent = subject ? `the agent ${subject}` : "an agent";
  const provider = subject ? `${subject} sign-in` : "a sign-in provider";
  const template = subject
    ? `the ${TEMPLATES[subject] ?? subject} email`
    : "an email template";

  switch (action) {
    case "instance.initialized":
      return subject
        ? `created the root account ${subject}`
        : "created the root account";
    case "settings.updated":
      return settingsChange(sections);
    case "key.rotated":
      return "rotated the signing key";

    case "user.created":
      return subject ? `added the user ${subject}` : "added a user";
    case "user.updated":
      return `edited ${user}`;
    case "user.disabled":
      return `turned off ${user}`;
    case "user.enabled":
      return `turned ${user} back on`;
    case "user.deleted":
      return `deleted ${user}`;
    case "user.password_reset_sent":
      return `sent ${user} a password reset code`;
    case "user.session_revoked":
      return `ended a session of ${user}`;
    case "user.sessions_revoked":
      return `ended every session of ${user}`;
    case "personal_token.deleted":
      return subject
        ? `revoked the personal token ${subject}`
        : "revoked a personal token";
    case "sso_identity.unlinked":
      return `disconnected a provider from ${user}`;

    case "admin.created":
      return `added ${admin}`;
    case "admin.updated":
      return `edited ${admin}`;
    case "admin.email_changed":
      return "changed their email";
    case "admin.password_changed":
      return "changed their password";
    case "admin.profile_updated":
      return "edited their profile";
    case "admin.disabled":
      return `turned off ${admin}`;
    case "admin.enabled":
      return `turned ${admin} back on`;
    case "admin.deleted":
      return `removed ${admin}`;
    case "admin.password_reset":
      return subject !== null && subject === actor
        ? "reset their password"
        : `reset the password of ${admin}`;

    case "agent.created":
      return `added ${agent}`;
    case "agent.updated":
      return `edited ${agent}`;
    case "agent.disabled":
      return `turned off ${agent}`;
    case "agent.enabled":
      return `turned ${agent} back on`;
    case "agent.deleted":
      return `deleted ${agent}`;
    case "agent.token_regenerated":
      return `replaced the token of ${agent}`;

    case "sso_provider.created":
      return `added ${provider}`;
    case "sso_provider.updated":
      return `edited ${provider}`;
    case "sso_provider.disabled":
      return `turned off ${provider}`;
    case "sso_provider.enabled":
      return `turned on ${provider}`;
    case "sso_provider.deleted":
      return `removed ${provider}`;

    case "email_template.updated":
      return `edited ${template}`;
    case "email_template.reset":
      return `reset ${template}`;

    default:
      return `made a change (${action})`;
  }
}

/** A change as a sentence: `lee@acme.dev turned off pat@acme.dev`. */
export function describeChange(change: Change): string {
  const actor = change.actor ?? "Someone";
  return `${ACTORS[actor] ?? actor} ${deed(change)}`;
}
