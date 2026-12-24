import type { Page } from "@playwright/test";
import { about, expect, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";
import { person } from "../harness/oidc.ts";
import { addProvider, readyProvider, signedIn, SSO_ENV, useOidc } from "../harness/sso.ts";
import { seeHeading } from "./instance.support.ts";

const app = useServer({ env: SSO_ENV });
const newOidc = useOidc(app);

const status = (page: Page) => page.getByTestId("provider-status");

/** Whether an app's sign-in page is offered provider `id`. */
async function offered(id: string): Promise<boolean> {
  const listed = await app.api.get("/auth/sso/providers", { record: false, token: null });
  return listed.data.some((item: { id: string }) => item.id === id);
}

test(
  "a cancelled test says so, and a second one can pass",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Cancelling at the provider brings the admin back with the reason and no way to turn the provider on. Testing again from there passes. After a reload the old result is gone and the provider is ready to turn on.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    const added = await addProvider(app, idp, { displayName: "Acme SSO" });
    await openAs(page, await app.root(), `/sso/${added.data.id}`);
    await step("Cancel at the provider", async () => {
      idp.next({ error: "access_denied" });
      await page.getByRole("button", { name: "Test sign-in" }).click();
      await expect(page.getByText("You cancelled at Keycloak")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/sso/${added.data.id}$`));
      await expect(status(page)).toHaveText("Off, needs a test");
      await expect(page.getByRole("button", { name: "Turn on" })).toHaveCount(0);
    });
    await step("Test again and sign in", async () => {
      idp.next(person("ana", "ana@dopbase.com"));
      await page.getByRole("button", { name: "Test again" }).click();
      await expect(status(page)).toHaveText("Off, ready to turn on");
      await expect(page.getByText("You cancelled at Keycloak")).toHaveCount(0);
    });
    await step("A reload shows the provider as off, with who passed the test", async () => {
      await page.reload();
      await expect(page.getByTestId("provider-off")).toContainText("ana@dopbase.com");
    });
  },
);

test(
  "a failed retest leaves a live provider on",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "The provider is on when a new test fails. The page explains the failure and says the provider is still on, and the app still offers it.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    const id = await readyProvider(app, idp, { displayName: "Acme SSO" });
    await openAs(page, await app.root(), `/sso/${id}`);
    await step("Test with an account whose email isn't verified", async () => {
      idp.next(person("eve", "eve@dopbase.com", { emailVerified: false }));
      await page.getByRole("button", { name: "Test sign-in" }).click();
      await expect(page.getByTestId("failed-test")).toContainText("Keycloak didn't confirm this email");
    });
    await step("The provider is still on, on the page and for the app", async () => {
      await expect(page.getByTestId("failed-test")).toContainText("Acme SSO is still on.");
      await expect(status(page)).toHaveText("On");
      expect(await offered(id)).toBe(true);
    });
  },
);

test(
  "a new client secret on a live provider asks first, then turns it off",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Saving a new secret would lock people out until a test passes, so the page asks. Cancel changes nothing. After the yes, the provider is off, the app no longer offers it, and it needs a new test.",
    ),
  },
  async ({ page }) => {
    const id = await readyProvider(app, await newOidc(), { displayName: "Acme SSO" });
    await openAs(page, await app.root(), `/sso/${id}`);
    const card = page.getByRole("form", { name: "Connection" });
    const dialog = page.getByRole("dialog", { name: "Save and turn Acme SSO off?" });
    await step("Cancel keeps the provider on", async () => {
      await card.getByLabel("New client secret").fill(app.value());
      await card.getByRole("button", { name: "Save" }).click();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toHaveCount(0);
      expect(await offered(id)).toBe(true);
    });
    await step("Save and turn off", async () => {
      await card.getByRole("button", { name: "Save" }).click();
      await dialog.getByRole("button", { name: "Save and turn off" }).click();
      await expect(status(page)).toHaveText("Off, needs a test");
      await expect(card.getByLabel("New client secret")).toHaveValue("");
      expect(await offered(id)).toBe(false);
    });
  },
);

test(
  "a provider turns off and back on without a new test",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Turn off in the Actions menu asks first, then the app stops offering the provider. Turn on works right away, because its test still counts.",
    ),
  },
  async ({ page }) => {
    const id = await readyProvider(app, await newOidc(), { displayName: "Acme SSO" });
    await openAs(page, await app.root(), `/sso/${id}`);
    await step("Turn it off", async () => {
      await page.getByTestId("provider-actions").click();
      await page.getByRole("menuitem", { name: "Turn off" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
      await expect(status(page)).toHaveText("Off, ready to turn on");
      expect(await offered(id)).toBe(false);
    });
    await step("Turn it back on", async () => {
      await page.getByRole("button", { name: "Turn on" }).click();
      await expect(status(page)).toHaveText("On");
      expect(await offered(id)).toBe(true);
    });
  },
);

test(
  "removing a provider disconnects its accounts and keeps them",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "The dialog counts the linked accounts and waits for the provider's name. After removing, the provider is gone from the list, the account that signed in with it still exists without links, and the old address says the provider doesn't exist.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    const id = await readyProvider(app, idp, { displayName: "Acme SSO" });
    const email = `${app.uniq("ana")}@dopbase.com`;
    const { user } = await signedIn(app, idp, id, person("ana", email));
    const root = await app.root();
    await openAs(page, root, `/sso/${id}`);
    await step("The dialog needs the provider's name", async () => {
      await page.getByTestId("provider-actions").click();
      await page.getByRole("menuitem", { name: "Remove provider" }).click();
      const dialog = page.getByRole("dialog", { name: "Remove Acme SSO?" });
      await expect(dialog).toContainText("This disconnects 1 account.");
      const remove = dialog.getByRole("button", { name: "Remove provider" });
      await expect(remove).toBeDisabled();
      await dialog.getByRole("textbox").fill("Acme SSO");
      await remove.click();
    });
    await step("The provider is gone and the account stays", async () => {
      await expect(page).toHaveURL(/\/sso$/);
      expect(await offered(id)).toBe(false);
      const kept = await root.api.must("GET", `/admin/users/${user.id}`, undefined, { record: false });
      expect(kept.email).toBe(email);
      const links = await root.api.get(`/admin/users/${user.id}/identities`, { record: false });
      expect(links.data).toEqual([]);
    });
    await step("Its old address says it doesn't exist", async () => {
      await page.goto(`/sso/${id}`);
      await expect(page.getByTestId("provider-missing")).toBeVisible();
    });
  },
);

test(
  "the provider page works on a phone",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "At 390 pixels wide nothing runs past the screen's edge, and the provider can be renamed and turned on.",
    ),
  },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const root = await app.root();
    const id = await readyProvider(app, await newOidc(), { displayName: "Acme SSO" });
    await root.api.must("PATCH", `/admin/sso/providers/${id}`, { enabled: false }, { record: false });
    await openAs(page, root, `/sso/${id}`);
    await seeHeading(page, "Acme SSO");
    await step("The page is no wider than the screen", async () => {
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(390);
    });
    await step("Rename it", async () => {
      const card = page.getByRole("form", { name: "Who can sign in" });
      await card.getByLabel("Button label").fill("Acme staff");
      await card.getByRole("button", { name: "Save" }).click();
      await seeHeading(page, "Acme staff");
    });
    await step("Turn it on", async () => {
      await page.getByRole("button", { name: "Turn on" }).click();
      await expect(status(page)).toHaveText("On");
    });
  },
);
