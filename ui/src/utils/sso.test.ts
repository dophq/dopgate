import { describe, expect, it } from "vitest";
import { splitDomains, ssoStartUrl, testFailure } from "./sso";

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

describe("testFailure", () => {
  it.each([
    ["failed", "Google turned down the sign-in"],
    ["cancelled", "You cancelled at Google"],
    ["provider_unavailable", "Dopgate couldn't reach Google"],
    ["email_unverified", "Google didn't confirm this email"],
    ["expired", "The test ran out of time"],
    ["rate_limited", "Too many sign-ins from this address"],
  ])("explains %s", (reason, title) => {
    expect(testFailure(reason, "Google").title).toBe(title);
  });

  it("points to the audit log for a reason it doesn't know", () => {
    expect(testFailure("<b>made up</b>", "Google")).toEqual({
      title: "The test didn't work",
      text: "Test again. The audit log has the details.",
    });
  });

  it("starts a sentence with a capital when the provider has no name", () => {
    expect(testFailure("failed", "your provider").title).toBe(
      "Your provider turned down the sign-in",
    );
    expect(testFailure("cancelled", "your provider").title).toBe(
      "You cancelled at your provider",
    );
  });
});
