import { describe, expect, it } from "vitest";
import { asksForIssuer, ssoGuide } from "./ssoGuides";

describe("ssoGuide", () => {
  it("falls back to the server's own hint for a preset without a guide", () => {
    expect(
      ssoGuide({
        id: "gitlab",
        label: "GitLab",
        hint: "Add an application.",
        issuer: "https://gitlab.com",
      }),
    ).toMatchObject({
      name: "GitLab",
      vendor: "GitLab",
      title: "Create a client in GitLab",
      steps: ["Add an application."],
    });
  });

  it("shows the server's own issuer in the hint when it has blanks", () => {
    const issuer = "https://login.example.com/<tenant>";
    expect(
      ssoGuide({ id: "microsoft", label: "", hint: "", issuer }).issuerHint,
    ).toBe(`${issuer}, with your Directory (tenant) ID.`);
  });
});

describe("asksForIssuer", () => {
  it("asks only when the issuer differs between customers", () => {
    expect(asksForIssuer({ id: "keycloak", protocol: "oidc" })).toBe(true);
    expect(asksForIssuer({ id: "google", protocol: "oidc" })).toBe(false);
    expect(asksForIssuer({ id: "github", protocol: "github" })).toBe(false);
  });
});
