// The page the console opens on.
import type { Page } from "@playwright/test";
import { about, expect, PASSWORD, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";

const app = useServer();

const tile = (page: Page, label: string) => page.getByTestId("stat-tile").filter({ hasText: label });

test(
  "a new server shows what to set up, and the totals after the first sign-in",
  {
    tag: ["@dashboard", "@console", "@smoke"],
    annotation: about(
      "Before anyone has signed in to the app, the dashboard lists the setup steps with the root account done. Each other step opens the page it needs. Naming the app ticks that step off. After the first user signs in, the totals, the warnings and the server details take its place.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    const started = page.getByTestId("get-started");
    const row = (title: string) => started.getByTestId("setup-step").filter({ hasText: title });
    await step("Open the home page as root", async () => {
      await openAs(page, root, "/");
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    });
    await step("Only the root account is done", async () => {
      await expect(started).toContainText("1 of 4 done");
      await expect(row("Create the root account")).toContainText(root.email);
      await expect(row("Create the root account")).toContainText("Done");
      await expect(page.getByTestId("stat-tile")).toHaveCount(0);
    });
    await step("The app name step opens Settings, and saving a name ticks it off", async () => {
      await row("Name your app").getByRole("link", { name: "Settings" }).click();
      await expect(page).toHaveURL(/\/settings$/);
      await app.settings("branding", { appName: "Acme" });
      await openAs(page, root, "/dashboard");
      await expect(started).toContainText("2 of 4 done");
      await expect(row("Name your app")).toContainText("Done");
    });
    await step("A user signs in to the app, and the totals show", async () => {
      await app.user("ana");
      await page.reload();
      await expect(tile(page, "Active users")).toContainText("100% of users");
      await expect(tile(page, "Unverified emails")).toContainText("0 joined in the last 7 days");
      await expect(started).toHaveCount(0);
    });
    await step("Emails still go to the log, and the warning opens Settings", async () => {
      const warning = page.getByTestId("attention-row").filter({ hasText: "Emails aren't going out" });
      await warning.getByRole("link", { name: "Settings" }).click();
      await expect(page).toHaveURL(/\/settings$/);
    });
  },
);

test(
  "a locked account and an admin's changes show up on the dashboard",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "An admin adds an agent in the console and sees it under Latest changes without reloading. Five wrong passwords lock a user, and the dashboard names the account and when it unlocks. The warning opens Users.",
    ),
  },
  async ({ page }) => {
    const sam = await app.admin("sam");
    const bea = await app.user("bea");
    await step("Open the dashboard, then add an agent on the Agents page", async () => {
      await openAs(page, sam, "/dashboard");
      await expect(page.getByTestId("changes-card")).toBeVisible();
      await page.getByRole("link", { name: "Agents", exact: true }).first().click();
      await page.getByTestId("new-agent").click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Name").fill("billing-sync");
      await dialog.getByRole("button", { name: "Create agent" }).click();
      await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
      await dialog.getByRole("button", { name: "Done" }).click();
    });
    await step("Back on the dashboard, the change is the newest one", async () => {
      await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dashboard" }).click();
      await expect(page.getByTestId("change-row").first()).toContainText(
        `${sam.email} added the agent billing-sync`,
      );
    });
    await step("Bea's password is wrong five times", async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        await app.api.post(
          "/auth/login",
          { email: bea.email, password: "not Bea's password" },
          { record: false },
        );
      }
      await page.reload();
    });
    await step("The dashboard names the account, and the warning opens Users", async () => {
      const warning = page.getByTestId("attention-row").filter({ hasText: "An account is locked" });
      await expect(warning).toContainText(new RegExp(`${bea.email} unlocks in \\d+ minutes\\.`));
      await warning.getByRole("link", { name: "Users" }).click();
      await expect(page).toHaveURL(/\/users$/);
    });
  },
);

test(
  "when the numbers can't be loaded the page says so and tries again",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "The request for the dashboard is made to fail. The page shows an error with a Try again button and no half-empty cards. Once the server answers again, the button loads the page.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("cal");
    await step("Open the dashboard while the request fails", async () => {
      await page.route("**/api/v1/admin/overview", (route) => route.abort());
      await openAs(page, root, "/dashboard");
      await expect(page.getByRole("alert")).toContainText("Couldn't load the dashboard");
      await expect(page.getByTestId("stat-tile")).toHaveCount(0);
    });
    await step("Try again once it works", async () => {
      await page.unroute("**/api/v1/admin/overview");
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(tile(page, "Unverified emails")).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
    });
  },
);
