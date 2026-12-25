import type { IdleAgent, ServerDetails } from "~/services/types";
import { daysSince, formatCount } from "~/utils/format";

function keyAge(createdAt: string | null, now: Date): string {
  if (!createdAt) return "None";
  const days = daysSince(createdAt, now);
  return days === 0 ? "New today" : `${formatCount(days, "day")} old`;
}

/** The rows of the Server card. */
export function serverFacts(
  server: ServerDetails,
  now: Date = new Date(),
): { label: string; value: string }[] {
  return [
    { label: "Version", value: server.version },
    { label: "Email server", value: server.emailServer ?? "Not set up" },
    { label: "Sign-up", value: server.signupOpen ? "Open" : "Closed" },
    { label: "Signing key", value: keyAge(server.signingKeyCreatedAt, now) },
    { label: "Admins", value: server.admins.toLocaleString() },
  ];
}

/** When an idle agent was last used. */
export function lastUsed(
  { lastUsedAt }: IdleAgent,
  now: Date = new Date(),
): string {
  return lastUsedAt
    ? `${formatCount(daysSince(lastUsedAt, now), "day")} ago`
    : "Never used";
}
