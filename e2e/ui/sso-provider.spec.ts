import type { Page } from "@playwright/test";
import { about, expect, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";
import { person } from "../harness/oidc.ts";
import { addProvider, readyProvider, signedIn, signIn, SSO_ENV, useOidc } from "../harness/sso.ts";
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
      "Cancelling at the provider brings the admin back with the reason and no way to turn the provider on. Testing again from there passes. After a reload the old result is gone and the provider is ready to turn on, or to test once more with another account.",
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
    await step("Test once more from there, as someone else", async () => {
      idp.next(person("ben", "ben@dopbase.com"));
      await page.getByTestId("provider-off").getByRole("button", { name: "Test again" }).click();
      await expect(page.getByText("You signed in as ben@dopbase.com")).toBeVisible();
      await expect(status(page)).toHaveText("Off, ready to turn on");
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
  "a test on a live provider says when the tester couldn't sign in",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "A test doesn't check the allowed domains, but a real sign-in does. When a test on a provider that is on passes with an email outside them, the page says that the test worked and that this account can't sign in to the app.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    const id = await readyProvider(app, idp, { allowedDomains: ["acme.dev"] });
    await openAs(page, await app.root(), `/sso/${id}`);
    await step("Test it as someone outside the allowed domain", async () => {
      idp.next(person("ana", "ana@dopbase.com"));
      await page.getByRole("button", { name: "Test sign-in" }).click();
      const result = page.getByRole("status").filter({ hasText: "The test worked." });
      await expect(result).toContainText("ana@dopbase.com isn't on an allowed domain");
      await expect(status(page)).toHaveText("On");
    });
  },
);

test(
  "sign-up can be turned off without a new test",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Create new accounts is a switch on the provider's page. Saving it off keeps the provider on, and someone without an account is then turned away.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    const id = await readyProvider(app, idp);
    await openAs(page, await app.root(), `/sso/${id}`);
    await step("Turn off Create new accounts and save", async () => {
      const card = page.getByRole("form", { name: "Who can sign in" });
      // The switch's input is visually hidden, so the click goes to its label.
      await card.getByRole("switch", { name: "Create new accounts" }).locator("xpath=..").click();
      await card.getByRole("button", { name: "Save" }).click();
      await expect(card.getByText("Saved")).toBeVisible();
      await expect(status(page)).toHaveText("On");
    });
    await step("Someone new can't sign in", async () => {
      const landed = await signIn(app, idp, id, person("new", `${app.uniq("new")}@dopbase.com`));
      expect(landed.params.get("error")).toBe("account_not_found");
    });
  },
);

test(
  "a new client secret on a live provider asks first, then turns it off",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Saving a new secret would lock people out until a test passes, so the page asks. Until it is saved, the page says why it can't test. Cancel changes nothing. After the yes, the provider is off, the app no longer offers it, and it needs a new test.",
    ),
  },
  async ({ page }) => {
    const id = await readyProvider(app, await newOidc(), { displayName: "Acme SSO" });
    await openAs(page, await app.root(), `/sso/${id}`);
    const card = page.getByRole("form", { name: "Connection" });
    const dialog = page.getByRole("dialog", { name: "Save and turn Acme SSO off?" });
    await step("Cancel keeps the provider on", async () => {
      await card.getByLabel("New client secret").fill(app.value());
      await expect(page.getByRole("button", { name: "Test sign-in" })).toBeDisabled();
      await expect(page.getByText("Can't test yet. Save or discard your changes first.")).toBeVisible();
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
  "a new issuer warns that it disconnects accounts, then does",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Links belong to the old issuer, so saving a new one removes them. The dialog says how many accounts that is. After the yes the provider is off, nothing is linked to it, and the account is still there.",
    ),
  },
  async ({ page }) => {
    const idp = await newOidc();
    const id = await readyProvider(app, idp, { displayName: "Moving SSO" });
    const { user } = await signedIn(app, idp, id, person("ana", `${app.uniq("ana")}@dopbase.com`));
    const root = await app.root();
    const other = await newOidc();
    await openAs(page, root, `/sso/${id}`);
    await step("Save another issuer and read the warning", async () => {
      const card = page.getByRole("form", { name: "Connection" });
      await card.getByLabel("Issuer URL").fill(other.issuer);
      await card.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("dialog", { name: "Save the new issuer?" })).toContainText(
        "This disconnects its 1 linked account. The accounts stay. It also turns Moving SSO off until a new test passes and you turn it back on.",
      );
    });
    await step("After the yes it is off and nothing is linked", async () => {
      await page.getByRole("dialog").getByRole("button", { name: "Save and disconnect" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(status(page)).toHaveText("Off, needs a test");
      const links = await root.api.get(`/admin/users/${user.id}/identities`, { record: false });
      expect(links.data).toEqual([]);
    });
  },
);

test(
  "a secret typed for one provider doesn't follow to another",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "The browser's history can jump straight from one provider's page to another's. The second page starts clean, without the secret typed on the first.",
    ),
  },
  async ({ page }) => {
    const first = await addProvider(app, await newOidc(), { displayName: "First SSO" });
    const second = await addProvider(app, await newOidc(), { displayName: "Second SSO" });
    await openAs(page, await app.root(), `/sso/${first.data.id}`);
    await seeHeading(page, "First SSO");
    const secret = page.getByLabel("New client secret");
    await step("Go to the other provider and type a secret", async () => {
      await page.getByTestId("breadcrumb").getByRole("link", { name: "Single sign-on" }).click();
      await page.getByTestId("provider-row").filter({ hasText: "Second SSO" }).click();
      await seeHeading(page, "Second SSO");
      await expect(page).toHaveURL(new RegExp(`/sso/${second.data.id}$`));
      await secret.fill(app.value());
    });
    await step("Jump back two pages to the first one", async () => {
      await page.evaluate(() => history.go(-2));
      await seeHeading(page, "First SSO");
      await expect(secret).toHaveValue("");
    });
  },
);

test(
  "a provider turns off and back on without a new test",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Turn off in the Actions menu asks first, then the app stops offering the provider. Turn on works right away, because its test still counts. The page mentions that whoever tested it isn't on an allowed domain, which doesn't stop anyone from turning it on.",
    ),
  },
  async ({ page }) => {
    // The harness tests it as root@dopbase.com.
    const id = await readyProvider(app, await newOidc(), {
      displayName: "Acme SSO",
      allowedDomains: ["acme.dev"],
    });
    await openAs(page, await app.root(), `/sso/${id}`);
    await step("Turn it off", async () => {
      await page.getByTestId("provider-actions").click();
      await page.getByRole("menuitem", { name: "Turn off" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
      await expect(status(page)).toHaveText("Off, ready to turn on");
      expect(await offered(id)).toBe(false);
    });
    await step("Turn it back on, past the note about the tester's email", async () => {
      await expect(page.getByTestId("provider-off")).toContainText(
        "root@dopbase.com isn't on an allowed domain",
      );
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
    const id = await readyProvider(app, idp, { displayName: "Leaving SSO" });
    await addProvider(app, await newOidc(), { displayName: "Staying SSO" });
    const email = `${app.uniq("ana")}@dopbase.com`;
    const { user } = await signedIn(app, idp, id, person("ana", email));
    const root = await app.root();
    await openAs(page, root, `/sso/${id}`);
    await step("The dialog needs the provider's name", async () => {
      await page.getByTestId("provider-actions").click();
      await page.getByRole("menuitem", { name: "Remove provider" }).click();
      const dialog = page.getByRole("dialog", { name: "Remove Leaving SSO?" });
      await expect(dialog).toContainText("This disconnects 1 account.");
      const remove = dialog.getByRole("button", { name: "Remove provider" });
      await expect(remove).toBeDisabled();
      await dialog.getByRole("textbox").fill("Leaving SSO");
      await remove.click();
    });
    await step("The provider is gone and the account stays", async () => {
      await expect(page).toHaveURL(/\/sso$/);
      const row = page.getByTestId("provider-row");
      await expect(row.filter({ hasText: "Staying SSO" })).toHaveCount(1);
      await expect(row.filter({ hasText: "Leaving SSO" })).toHaveCount(0);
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
      "At 390 pixels wide nothing runs past the screen's edge, the provider's facts come before its cards, and the provider can be renamed and turned on.",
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
      const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
      expect(await top("provider-facts")).toBeLessThan(await top("provider-off"));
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
