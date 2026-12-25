import { describe, expect, it } from "vitest";
import {
  canAddProviders,
  issuerChanged,
  issuerProblem,
  outsideDomains,
  splitDomains,
  ssoStartUrl,
  testFailure,
} from "./sso";
import { ssoGuide } from "./ssoGuides";

describe("splitDomains", () => {
  it("reads domains the way the server stores them", () => {
    expect(splitDomains(" @Acme.com, acme.dev;acme.com\nacme.org ")).toEqual([
      "acme.com",
      "acme.dev",
      "acme.org",
    ]);
  });

  it("reads an empty field as no domains", () => {
    expect(splitDomains(" , ")).toEqual([]);
  });
});

describe("ssoStartUrl", () => {
  it("swaps only the end of the callback URL for the provider's start", () => {
    expect(
      ssoStartUrl(
        "https://callback.acme.com/api/v1/auth/sso/callback",
        "sso_1",
      ),
    ).toBe("https://callback.acme.com/api/v1/auth/sso/sso_1/start");
  });
});

const google = { vendor: "Google" };

describe("testFailure", () => {
  it.each([
    ["failed", "The sign-in at Google didn't go through"],
    ["cancelled", "You cancelled at Google"],
    ["provider_unavailable", "Dopgate couldn't reach Google"],
    ["email_unverified", "Google didn't confirm this email"],
    ["expired", "The test ran out of time"],
    ["rate_limited", "Too many sign-ins from this address"],
  ])("explains %s", (reason, title) => {
    expect(testFailure(reason, google).title).toBe(title);
  });

  it("points to the audit log for a reason it doesn't know", () => {
    expect(testFailure("<b>made up</b>", google)).toEqual({
      title: "The test didn't work",
      text: "Test again. The audit log has the details.",
    });
  });

  it("starts a sentence with a capital when the provider has no name", () => {
    const other = { vendor: "your provider" };
    expect(testFailure("email_unverified", other).title).toBe(
      "Your provider didn't confirm this email",
    );
    expect(testFailure("cancelled", other).title).toBe(
      "You cancelled at your provider",
    );
  });

  it("names scopes and signing keys only where the provider has them", () => {
    const github = ssoGuide({ id: "github", label: "", hint: "", issuer: "" });
    expect(testFailure("failed", google).text).toContain("signing keys");
    expect(testFailure("failed", github).text).not.toContain("signing keys");
  });

  it("names the claims to add when Microsoft doesn't confirm an email", () => {
    const microsoft = ssoGuide({
      id: "microsoft",
      label: "",
      hint: "",
      issuer: "",
    });
    expect(testFailure("email_unverified", microsoft).text).toContain(
      "email and xms_edov",
    );
    expect(testFailure("email_unverified", google).text).toBe(
      "Test again with an account whose email is verified.",
    );
  });
});

describe("outsideDomains", () => {
  it.each([
    ["ana@acme.com", ["acme.com"], false],
    ["ana@Acme.com", ["acme.com"], false],
    ["ana@gmail.com", ["acme.com", "acme.dev"], true],
    ["ana@eu.acme.com", ["acme.com"], true],
    ["ana@gmail.com", [], false],
  ])("%s with %j is %s", (email, allowed, outside) => {
    expect(outsideDomains(email, allowed)).toBe(outside);
  });
});

describe("issuerChanged", () => {
  it.each([
    ["https://id.acme.com/", " https://id.acme.com ", false],
    ["https://id.acme.com", "https://id.acme.com/", false],
    ["https://id.acme.com/a", "https://id.acme.com/b", true],
  ])("from %s to %j is %s", (saved, typed, changed) => {
    expect(issuerChanged(saved, typed)).toBe(changed);
  });
});

describe("issuerProblem", () => {
  it.each([
    "https://id.acme.com/realms/main",
    " https://id.acme.com/ ",
    "http://127.0.0.1:8080/realms/main",
  ])("takes %j", (typed) => {
    expect(issuerProblem(typed, "https://id.example.com")).toBeNull();
  });

  it.each([
    "id.acme.com",
    "http://id.acme.com",
    "https://id.acme.com/?realm=main",
    "https://id.acme.com/#main",
    "https://id.acme.com?",
    "https://id.acme.com/#",
  ])("refuses %j and shows the provider's own example", (typed) => {
    expect(issuerProblem(typed, "https://<org>.okta.com")).toBe(
      "Enter an https:// address without a query, such as https://<org>.okta.com.",
    );
  });
});

describe("canAddProviders", () => {
  const server = { canStoreSecrets: true, publicUrlSecure: true };
  it.each([
    [null, false],
    [{ ...server, canStoreSecrets: false }, false],
    [{ ...server, publicUrlSecure: false }, false],
    [server, true],
  ])("with %j is %s", (state, can) => {
    expect(canAddProviders(state)).toBe(can);
  });
});
