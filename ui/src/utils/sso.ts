import type { SsoProvider } from "~/services/types";

/** Off providers split in two: ready to turn on, or waiting for a test. */
export type SsoState = "on" | "off" | "untested";

export function ssoState(
  provider: Pick<SsoProvider, "enabled" | "testedAt">,
): SsoState {
  if (provider.enabled) return "on";
  return provider.testedAt ? "off" : "untested";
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

/**
 * What to say when a test comes back with `?error=<reason>`. `vendor` is
 * who the admin signed in with, such as "Google" or "your provider".
 */
export function testFailure(reason: string, vendor: string): TestFailure {
  switch (reason) {
    case "failed":
      return {
        title: `${capitalized(vendor)} turned down the sign-in`,
        text: "Check the client ID and client secret under Connection, then test again.",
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
        text: "Test again with an account whose email is verified.",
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
