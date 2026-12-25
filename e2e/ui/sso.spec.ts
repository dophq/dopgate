import { about, expect, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";
import { person } from "../harness/oidc.ts";
import { addProvider, readyProvider, signedIn, SSO_ENV, useOidc } from "../harness/sso.ts";
import { seeHeading } from "./instance.support.ts";

const app = useServer({ env: SSO_ENV });
const newOidc = useOidc(app);

test.describe.configure({ mode: "serial" });

test(
  "a server without providers offers every one it knows, and a pick opens its steps",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Before the first provider is added, the page shows a tile for each preset the server has. Picking one opens the add page for it, with the server's callback URL to paste there.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    const presets = (await root.api.get("/admin/sso/presets", { record: false })).data;
    await openAs(page, root, "/sso");
    await seeHeading(page, "Single sign-on");
    await step("There is one tile per preset", async () => {
      await expect(page.getByTestId("provider-tiles").getByRole("link")).toHaveCount(presets.length);
      await expect(page.getByTestId("add-provider")).toHaveCount(0);
    });
    await step("Keycloak's tile opens its steps with the callback URL", async () => {
      await page.getByRole("link", { name: "Keycloak" }).click();
      await expect(page).toHaveURL(/\/sso\/new\?provider=keycloak$/);
      await seeHeading(page, "Add Keycloak");
      await expect(page.getByRole("group", { name: "Callback URL" })).toHaveText(
        `${app.url}/api/v1/auth/sso/callback`,
      );
    });
  },
);

test(
  "the list shows which providers are on, who can use them and how many do",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "One provider is on with an allowed domain and a linked account, another was just added. Each row shows its own status, domains and count, a row opens its provider, and Add provider opens the page to pick another.",
    ),
  },
  async ({ page }) => {
    const acme = await newOidc();
    const live = await readyProvider(app, acme, {
      displayName: "Acme SSO",
      allowedDomains: ["dopbase.com"],
    });
    await signedIn(app, acme, live, person("ana", `${app.uniq("ana")}@dopbase.com`));
    await addProvider(app, await newOidc(), { displayName: "Partners" });

    await openAs(page, await app.root(), "/sso");
    const row = (name: string) => page.getByTestId("provider-row").filter({ hasText: name });
    await step("Acme SSO is on for one domain and has one linked account", async () => {
      await expect(row("Acme SSO").getByRole("cell")).toContainText([
        /Acme SSO\s*Keycloak/,
        "On",
        "dopbase.com",
      ]);
      await expect(row("Acme SSO").getByRole("cell").nth(3)).toHaveText("1");
    });
    await step("Partners still needs a test and lets in any email", async () => {
      await expect(row("Partners").getByRole("cell")).toContainText([
        "Partners",
        "Needs a test",
        "Any email",
      ]);
      await expect(row("Partners").getByRole("cell").nth(3)).toHaveText("0");
      await expect(row("Partners").getByRole("cell").nth(4)).toHaveText("Never");
    });
    await step("A click on the row opens the provider", async () => {
      await row("Acme SSO").getByText("On", { exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/sso/${live}$`));
      await seeHeading(page, "Acme SSO");
    });
    await step("Add provider opens the tiles", async () => {
      await page.goBack();
      await page.getByTestId("add-provider").click();
      await expect(page).toHaveURL(/\/sso\/new$/);
      await expect(page.getByTestId("provider-tiles")).toBeVisible();
    });
  },
);
