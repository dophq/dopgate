import { about, expect, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";
import { seeHeading } from "./instance.support.ts";

const app = useServer({
  serviceKey: false,
  relaxLimits: false,
  env: { DOPGATE_PUBLIC_URL: "http://auth.example.com" },
});

test(
  "a server that can't run single sign-on says what it needs",
  {
    tag: ["@console", "@sso"],
    annotation: about(
      "Without a service key and with a plain HTTP address, no provider can be saved or tested. The page names both settings and the tiles can't be picked. The add page doesn't show its form either.",
    ),
  },
  async ({ page }) => {
    await openAs(page, await app.root(), "/sso");
    await seeHeading(page, "Single sign-on");
    await step("The page names both settings", async () => {
      await expect(page.getByText("DOPGATE_SERVICE_KEY")).toBeVisible();
      await expect(page.getByText("DOPGATE_PUBLIC_URL")).toBeVisible();
    });
    await step("No provider can be picked", async () => {
      const tiles = page.getByTestId("provider-tiles");
      await expect(tiles.getByRole("button", { name: "Google" })).toBeDisabled();
      await expect(tiles.getByRole("link")).toHaveCount(0);
    });
    await step("The add page has no form", async () => {
      await page.goto("/sso/new?provider=google");
      await expect(page.getByText("DOPGATE_SERVICE_KEY")).toBeVisible();
      await expect(page.getByTestId("provider-form")).toHaveCount(0);
    });
  },
);
