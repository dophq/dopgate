import type { Page } from "@playwright/test";
import { about, expect, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";
import { person, type Oidc } from "../harness/oidc.ts";
import { useOidc } from "../harness/sso.ts";
import { seeHeading } from "./instance.support.ts";

const app = useServer();
const newOidc = useOidc(app);

/** Fills the details of `idp` into the add page's form. */
async function fillDetails(page: Page, idp: Oidc, label: string): Promise<void> {
  const form = page.getByTestId("provider-form");
  await form.getByLabel("Issuer URL").fill(idp.issuer);
  await form.getByLabel("Client ID").fill(idp.clientId);
  await form.getByLabel("Client secret", { exact: true }).fill(idp.clientSecret);
  await form.getByLabel("Button label").fill(label);
}

/** The labels an app's sign-in page gets from the public list. */
async function publicLabels(): Promise<string[]> {
  const listed = await app.api.get("/auth/sso/providers", { record: false, token: null });
  return listed.data.map((item: { displayName: string }) => item.displayName);
}

test(
  "an admin adds a provider, tests it and turns it on in one go",
  {
    tag: ["@console", "@sso", "@smoke"],
    annotation: about(
      "Save and test sign-in saves the provider, sends the browser through a sign-in at a provider on another site and brings it back to the provider's page. The admin is still signed in, the page names the account that signed in at the provider, and the result is gone from the address. The provider reaches the app's public list only after Turn on. Any admin can do this, not just root.",
    ),
  },
  async ({ page }) => {
    // On another site than the console, whose session cookie is SameSite=Strict.
    const idp = await newOidc("localhost");
    await openAs(page, await app.admin("sam"), "/sso/new?provider=keycloak");
    await step("Fill in the details and send the browser to the provider", async () => {
      await fillDetails(page, idp, "Acme SSO");
      await page.getByLabel("Allowed domains").fill("@Dopbase.com");
      idp.next(person("ana", "ana@dopbase.com"));
      await page.getByRole("button", { name: "Save and test sign-in" }).click();
    });
    await step("The browser comes back to the provider's page with the test done", async () => {
      await seeHeading(page, "Acme SSO");
      await expect(page).toHaveURL(/\/sso\/sso_\w+$/);
      await expect(page.getByTestId("provider-status")).toHaveText("Off, ready to turn on");
      await expect(page.getByText(/You signed in as ana@dopbase\.com\./)).toBeVisible();
      expect(idp.tokenRequests()).toBe(1);
      expect(await publicLabels()).not.toContain("Acme SSO");
    });
    await step("The typed domain was saved without its @", async () => {
      await expect(page.getByLabel("Allowed domains")).toHaveValue("dopbase.com");
    });
    await step("Turn on offers it to the app's users", async () => {
      await page.getByRole("button", { name: "Turn on" }).click();
      await expect(page.getByTestId("provider-status")).toHaveText("On");
      expect(await publicLabels()).toContain("Acme SSO");
      const id = page.url().split("/").pop();
      await expect(page.getByRole("group", { name: "Start URL" })).toHaveText(
        `${app.url}/api/v1/auth/sso/${id}/start`,
      );
    });
  },
);

test(
  "a wrong issuer is shown on its field, and saving once adds one provider",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "The server can't read the issuer's configuration, so the form stays filled in with the reason on the issuer field. With the right issuer, Save without testing opens the provider, off and untested. Another provider can't be picked while it saves. The Back button then skips the form, so it can't be sent twice.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    await openAs(page, await app.root(), "/sso");
    await page.goto("/sso/new?provider=keycloak");
    await step("The wrong issuer is refused", async () => {
      await fillDetails(page, idp, "Partners");
      await page.getByLabel("Issuer URL").fill(`${idp.issuer}/nope`);
      await page.getByRole("button", { name: "Save without testing" }).click();
      await expect(page.getByLabel("Issuer URL")).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByLabel("Client ID")).toHaveValue(idp.clientId);
    });
    await step("The right one saves, and the provider waits for a test", async () => {
      await page.getByLabel("Issuer URL").fill(idp.issuer);
      let letThrough = () => {};
      const held = new Promise<void>((resolve) => (letThrough = resolve));
      await page.route("**/admin/sso/providers", async (route) => {
        if (route.request().method() === "POST") await held;
        await route.continue();
      });
      await page.getByRole("button", { name: "Save without testing" }).click();
      await expect(page.getByRole("button", { name: "Change" })).toBeDisabled();
      letThrough();
      await seeHeading(page, "Partners");
      await expect(page.getByTestId("provider-status")).toHaveText("Off, needs a test");
      await expect(page.getByRole("button", { name: "Turn on" })).toHaveCount(0);
    });
    await step("Back returns to the list, which has it once", async () => {
      await page.goBack();
      await expect(page).toHaveURL(/\/sso$/);
      await expect(page.getByTestId("provider-row").filter({ hasText: "Partners" })).toHaveCount(1);
    });
  },
);

test(
  "Change goes back to the providers, and GitHub asks for no issuer",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "The form belongs to the picked provider. Change shows the tiles again, a new pick starts with empty fields, and GitHub can be saved with only a client ID and secret.",
    ),
  },
  async ({ page }) => {
    await openAs(page, await app.root(), "/sso/new?provider=generic");
    await seeHeading(page, "Add another provider");
    await step("Pick another provider after typing", async () => {
      await page.getByLabel("Client ID").fill("other-client");
      await page.getByLabel("Client secret", { exact: true }).fill(app.value());
      await page.getByRole("button", { name: "Change" }).click();
      await page.getByTestId("provider-tiles").getByRole("link", { name: "GitHub" }).click();
      await seeHeading(page, "Add GitHub");
      await expect(page.getByLabel("Client ID")).toHaveValue("");
      await expect(page.getByLabel("Client secret", { exact: true })).toHaveValue("");
      await expect(page.getByLabel("Issuer URL")).toHaveCount(0);
    });
    await step("A client ID and secret are enough", async () => {
      await page.getByLabel("Client ID").fill("gh-client");
      await page.getByLabel("Client secret", { exact: true }).fill(app.value());
      await page.getByRole("button", { name: "Save without testing" }).click();
      await seeHeading(page, "GitHub");
      await expect(page.getByTestId("provider-status")).toHaveText("Off, needs a test");
    });
  },
);
