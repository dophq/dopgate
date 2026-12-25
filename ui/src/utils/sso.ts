import { hasCode } from "~/services/api";
import type { SsoProvider, SsoProviderList } from "~/services/types";
import type { SsoGuide } from "./ssoGuides";

/** Off providers split in two: ready to turn on, or waiting for a test. */
export type SsoState = "on" | "off" | "untested";

export function ssoState(
  provider: Pick<SsoProvider, "enabled" | "testedAt">,
): SsoState {
  if (provider.enabled) return "on";
  return provider.testedAt ? "off" : "untested";
}

/** False while the server can't save a secret or run a test. */
export function canAddProviders(
  server: Pick<SsoProviderList, "canStoreSecrets" | "publicUrlSecure"> | null,
): boolean {
  return server !== null && server.canStoreSecrets && server.publicUrlSecure;
}

/** `acme.com, @acme.dev` as the server stores it: lowercase, no `@`. */
export function splitDomains(text: string): string[] {
  const domains = text
    .split(/[\s,;]+/)
    .map((entry) => entry.replace(/^@+/, "").toLowerCase())
    .filter(Boolean);
  return [...new Set(domains)];
}

/** Where an app sends people to sign in through a provider. */
export function ssoStartUrl(callbackUrl: string, providerId: string): string {
  return callbackUrl.replace(/callback$/, `${providerId}/start`);
}

export interface TestFailure {
  title: string;
  text: string;
}

const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** What to say when a test comes back with `?error=<reason>`. */
export function testFailure(
  reason: string,
  {
    vendor,
    failedHint,
    unconfirmedHint,
  }: Pick<SsoGuide, "vendor" | "failedHint" | "unconfirmedHint">,
): TestFailure {
  switch (reason) {
    // The server gives this one reason for a refused client, a refused
    // scope and an ID token that fails a check.
    case "failed":
      return {
        title: `The sign-in at ${vendor} didn't go through`,
        text: `${capitalized(vendor)} refused it, or its answer failed a check. ${
          failedHint ??
          `Check the client ID and client secret under Connection first, then the client's scopes and signing keys at ${vendor}.`
        }`,
      };
    case "cancelled":
      return {
        title: `You cancelled at ${vendor}`,
        text: "Test again when you're ready.",
      };
    case "provider_unavailable":
      return {
        title: `Dopgate couldn't reach ${vendor}`,
        text: "Check that the server can connect to it, then test again.",
      };
    case "email_unverified":
      return {
        title: `${capitalized(vendor)} didn't confirm this email`,
        text:
          unconfirmedHint ??
          "Test again with an account whose email is verified.",
      };
    case "expired":
      return {
        title: "The test ran out of time",
        text: "Start it again and finish within 10 minutes, in this browser.",
      };
    case "rate_limited":
      return {
        title: "Too many sign-ins from this address",
        text: "Wait a little, then test again.",
      };
    default:
      return {
        title: "The test didn't work",
        text: "Test again. The audit log has the details.",
      };
  }
}

/**
 * Whether `email` is outside a provider's allowed domains. A test passes
 * without checking them, but a real sign-in doesn't.
 */
export function outsideDomains(
  email: string | null,
  allowed: string[],
): boolean {
  if (!email || allowed.length === 0) return false;
  return !allowed.includes(email.split("@").pop()!.toLowerCase());
}

/** The server refused the issuer, so its message belongs on that field. */
export function issuerRefused(cause: unknown): boolean {
  return (
    hasCode(cause, "SSO_ISSUER_INVALID") ||
    hasCode(cause, "SSO_DISCOVERY_FAILED")
  );
}

/**
 * Whether two issuer URLs differ. The server tries both spellings of a
 * slash at the end and keeps the one the provider answers to.
 */
export function issuerChanged(saved: string, typed: string): boolean {
  const bare = (url: string) => url.trim().replace(/\/$/, "");
  return bare(saved) !== bare(typed);
}

/**
 * What is wrong with a typed issuer URL, or null. The same rule as the
 * server's, which takes plain HTTP only from this machine. `example` is the
 * issuer that the provider's preset shows.
 */
export function issuerProblem(typed: string, example: string): string | null {
  const format = `Enter an https:// address without a query, such as ${example}.`;
  if (!typed.trim()) return "Enter the issuer URL.";
  let url: URL;
  try {
    url = new URL(typed.trim());
  } catch {
    return format;
  }
  const local = /^(localhost|127\.[\d.]+|\[::1\])$/.test(url.hostname);
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && local);
  return secure && !/[?#]/.test(url.href) ? null : format;
}
