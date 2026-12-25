import type { Component } from "vue";
import {
  Auth0Logo,
  ClerkLogo,
  GitHubLogo,
  GoogleLogo,
  KeycloakLogo,
  MicrosoftLogo,
  OktaLogo,
  OpenIdLogo,
  SupabaseLogo,
} from "~/assets/providers";
import type { SsoPreset } from "~/services/types";

/** How to set one provider up, in the words its own console uses. */
export interface SsoGuide {
  /** The name on its tile, such as "Microsoft Entra ID". */
  name: string;
  /** Who people sign in with, inside a sentence. */
  vendor: string;
  /** Where the client is made, inside a sentence. */
  place: string;
  /** Heading of the step that makes the client. */
  title: string;
  steps: string[];
  /** The last step: which field the callback URL goes in. */
  callbackStep: string;
  link?: { label: string; url: string };
  /** Where the client ID and secret are. */
  detailsNote?: string;
  clientIdHint?: string;
  issuerHint?: string;
  /** What goes in the blanks of the preset's issuer. The hint shows both. */
  issuerBlanks?: string;
  /** What to check when a sign-in fails, if it isn't an OpenID provider. */
  failedHint?: string;
  /** What to check when it didn't confirm an email, if that isn't obvious. */
  unconfirmedHint?: string;
  /** Who gets in while no domain is listed. */
  anyone: string;
  /** Left out when the brand's rules don't allow showing it. */
  logo?: Component;
}

const GUIDES: Record<string, SsoGuide> = {
  google: {
    name: "Google",
    vendor: "Google",
    place: "Google Cloud",
    title: "Create a client in Google Cloud",
    steps: [
      "In Google Auth Platform, open Clients and create a client.",
      "Choose Web application as the application type.",
    ],
    callbackStep: "Under Authorized redirect URIs, add this address:",
    link: {
      label: "Open Google Cloud",
      url: "https://console.developers.google.com/auth/clients",
    },
    detailsNote:
      "Google shows the secret once, right after you create the client.",
    clientIdHint: "From Google Auth Platform, under Clients.",
    anyone: "anyone with a Google account",
    logo: GoogleLogo,
  },
  microsoft: {
    name: "Microsoft Entra ID",
    vendor: "Microsoft",
    place: "the Microsoft Entra admin center",
    title: "Register an app in Microsoft Entra",
    steps: [
      "Under Entra ID, open App registrations and add a new registration.",
      "Under Certificates & secrets, add a client secret and copy its Value. Entra shows it once.",
      "In Manifest, add email and xms_edov to idToken under optionalClaims. Without them, Dopgate can't tell that an email is confirmed.",
    ],
    callbackStep:
      "Under Authentication, add a Web redirect URI with this address:",
    link: {
      label: "Open Microsoft Entra",
      url: "https://entra.microsoft.com",
    },
    detailsNote: "The client ID and tenant ID are on the app's Overview page.",
    clientIdHint: "Application (client) ID on the app's Overview page.",
    issuerBlanks: "your Directory (tenant) ID",
    unconfirmedHint:
      "Check that idToken in the app's Manifest lists the optional claims email and xms_edov, and that your tenant owns the email's domain. Then test again.",
    anyone: "anyone in your Entra tenant",
    logo: MicrosoftLogo,
  },
  github: {
    name: "GitHub",
    vendor: "GitHub",
    place: "GitHub",
    title: "Create an OAuth app in GitHub",
    steps: [
      "In Settings, Developer settings, open OAuth apps and create one.",
      "Set Homepage URL to your app's address.",
    ],
    callbackStep: "Set Authorization callback URL to this address:",
    link: {
      label: "Open GitHub",
      url: "https://github.com/settings/developers",
    },
    detailsNote:
      "Both are on the OAuth app's page. Generate a client secret there first.",
    clientIdHint: "On the OAuth app's page in GitHub.",
    failedHint: "Check the client ID and client secret under Connection.",
    anyone: "anyone with a GitHub account",
    logo: GitHubLogo,
  },
  okta: {
    name: "Okta",
    vendor: "Okta",
    place: "the Okta Admin Console",
    title: "Create an app integration in Okta",
    steps: [
      "Under Applications, create an app integration.",
      "Choose OIDC - OpenID Connect, then Web Application.",
    ],
    callbackStep: "Add this address to Sign-in redirect URIs:",
    detailsNote: "Both are on the app's General tab, under Client Credentials.",
    clientIdHint: "On the app's General tab, under Client Credentials.",
    issuerHint: "Your Okta address, without a path.",
    anyone: "anyone assigned to the app in Okta",
    logo: OktaLogo,
  },
  auth0: {
    name: "Auth0",
    vendor: "Auth0",
    place: "the Auth0 dashboard",
    title: "Create an application in Auth0",
    steps: [
      "Under Applications, create an application.",
      "Choose Regular Web Applications.",
    ],
    callbackStep:
      "On its Settings tab, add this address to Allowed Callback URLs:",
    link: {
      label: "Open Auth0",
      url: "https://manage.auth0.com/#/applications",
    },
    detailsNote: "Both are on the Settings tab, under Basic Information.",
    clientIdHint: "On the application's Settings tab.",
    issuerHint: "https:// and the Domain from the Settings tab.",
    anyone: "anyone who can sign in to your Auth0 tenant",
    logo: Auth0Logo,
  },
  // AWS allows its product names in other products, but not its logos.
  cognito: {
    name: "Amazon Cognito",
    vendor: "Amazon Cognito",
    place: "the Amazon Cognito console",
    title: "Create an app client in Amazon Cognito",
    steps: [
      "In your user pool, create an app client. Choose Traditional web application, which gives it a secret.",
      "Allow the openid, email and profile scopes.",
    ],
    callbackStep: "Add this address to Allowed callback URLs:",
    link: {
      label: "Open Amazon Cognito",
      url: "https://console.aws.amazon.com/cognito/v2/idp/user-pools",
    },
    detailsNote: "Both are on the app client's page in your user pool.",
    clientIdHint: "On the app client's page in your user pool.",
    issuerBlanks: "your pool's region and ID",
    anyone: "anyone in your user pool",
  },
  clerk: {
    name: "Clerk",
    vendor: "Clerk",
    place: "the Clerk dashboard",
    title: "Create an OAuth application in Clerk",
    steps: [
      "Open OAuth applications and create one.",
      "Give it the openid, email and profile scopes.",
    ],
    callbackStep: "On its settings page, add this address to Redirect URIs:",
    link: {
      label: "Open Clerk",
      url: "https://dashboard.clerk.com/~/oauth-applications",
    },
    detailsNote:
      "Clerk shows the secret once, right after you create the application.",
    clientIdHint: "Under Application credentials in Clerk.",
    issuerHint: "Your Frontend API URL, from Clerk's API keys page.",
    anyone: "anyone who can sign in to your Clerk app",
    logo: ClerkLogo,
  },
  supabase: {
    name: "Supabase",
    vendor: "Supabase",
    place: "the Supabase dashboard",
    title: "Add an OAuth client in Supabase",
    steps: [
      "Under Authentication, OAuth Server, turn the server on and set up its authorization page.",
      "Switch the project to asymmetric JWT signing keys. Dopgate refuses HS256.",
      "Under Authentication, OAuth Apps, add a client and choose Confidential.",
    ],
    callbackStep: "Add this address to its Redirect URIs:",
    link: {
      label: "Open Supabase",
      url: "https://supabase.com/dashboard",
    },
    detailsNote:
      "Supabase shows the secret once, right after you create the client.",
    clientIdHint: "Under Authentication, OAuth Apps.",
    issuerHint: "Your project's address with /auth/v1 at the end.",
    anyone: "anyone who can sign in to your Supabase project",
    logo: SupabaseLogo,
  },
  keycloak: {
    name: "Keycloak",
    vendor: "Keycloak",
    place: "Keycloak",
    title: "Create a client in Keycloak",
    steps: [
      "In your realm's admin console, open Clients and create an OpenID Connect client.",
      "Turn on Client authentication, and keep Standard flow on.",
    ],
    callbackStep: "Add this address to Valid redirect URIs:",
    detailsNote: "The secret is on the client's Credentials tab.",
    clientIdHint: "From your realm's admin console, under Clients.",
    issuerHint: "Your Keycloak address, then /realms/ and the realm's name.",
    anyone: "anyone with an account in the realm",
    logo: KeycloakLogo,
  },
  generic: {
    name: "Other provider",
    vendor: "your provider",
    place: "your provider's console",
    title: "Create a client at your provider",
    steps: [
      "Any OpenID Connect provider works, such as Authentik, Zitadel or Rauthy. Create a client that has a secret and uses the authorization code flow.",
      "Allow the openid, email and profile scopes.",
    ],
    callbackStep: "Give it this redirect or callback URL:",
    issuerHint:
      "The issuer value from its /.well-known/openid-configuration page.",
    anyone: "anyone with an account there",
    logo: OpenIdLogo,
  },
};

/**
 * The guide for a preset. A server can offer a preset this console has no
 * guide for: its label and hint then stand in for the steps.
 */
export function ssoGuide(
  preset: Pick<SsoPreset, "id" | "label" | "hint" | "issuer">,
): SsoGuide {
  const guide = GUIDES[preset.id] ?? {
    name: preset.label,
    vendor: preset.label,
    place: preset.label,
    title: `Create a client in ${preset.label}`,
    steps: [preset.hint],
    callbackStep: "Give it this callback URL:",
    anyone: `anyone who can sign in to ${preset.label}`,
  };
  return guide.issuerBlanks
    ? { ...guide, issuerHint: `${preset.issuer}, with ${guide.issuerBlanks}.` }
    : guide;
}

/** Google has one issuer for everyone, so the form doesn't ask for it. */
export function asksForIssuer(
  preset: Pick<SsoPreset, "id" | "protocol">,
): boolean {
  return preset.protocol === "oidc" && preset.id !== "google";
}
