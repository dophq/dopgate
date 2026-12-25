// The page the console opens on.
import type { Page } from "@playwright/test";
import { about, expect, PASSWORD, step, test, useServer } from "../harness/index.ts";
import { openAs, slideFinger } from "../harness/helpers.ts";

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
    await step("The Server card says what is set up", async () => {
      const server = page.getByTestId("server-card");
      await expect(server).toContainText(/Email server\s*Not set up/);
      await expect(server).toContainText(/Sign-up\s*Open/);
      await expect(server).toContainText(/Signing key\s*New today/);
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
      "An admin adds an agent in the console and sees it under Latest changes without reloading. Five wrong passwords lock a user, and the dashboard names the account and when it unlocks. The warning opens Users with only the locked account listed.",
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
    await step("The dashboard names the account, and the warning opens the locked users", async () => {
      const warning = page.getByTestId("attention-row").filter({ hasText: "An account is locked" });
      await expect(warning).toContainText(new RegExp(`${bea.email} unlocks in \\d+ minutes\\.`));
      await warning.getByRole("link", { name: "Users" }).click();
      await expect(page).toHaveURL(/\/users\?status=locked$/);
      await expect(page.getByTestId("user-row")).toHaveCount(1);
      await expect(page.getByTestId("user-row")).toContainText(bea.email);
    });
  },
);

test(
  "a burst of failed sign-ins opens the audit log for that address",
  {
    tag: ["@dashboard", "@console", "@audit"],
    annotation: about(
      "Twenty wrong passwords come from one address and one more from another. The dashboard warns about the first address, and the warning opens the audit log with only its twenty tries. Audit log in the sidebar then shows everything again.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    const gus = await app.user("gus");
    const fail = async (address: string) => {
      const refused = await app.api.post(
        "/auth/login",
        { email: gus.email, password: "not Gus's password" },
        {
          record: false,
          headers: { "X-Dopgate-Backend-Key": app.serviceKey, "X-Dopgate-Client-IP": address },
        },
      );
      expect(refused.status).toBe(401);
    };
    await step("Twenty tries fail from one address, and one from another", async () => {
      for (let attempt = 0; attempt < 20; attempt++) await fail("203.0.113.50");
      await fail("198.51.100.9");
    });
    await step("The dashboard warns about the address", async () => {
      await openAs(page, root, "/dashboard");
      const warning = page
        .getByTestId("attention-row")
        .filter({ hasText: "20 failed sign-ins from one address" });
      await expect(warning).toContainText("203.0.113.50 tried 1 account");
      await warning.getByRole("link", { name: "Audit log" }).click();
    });
    await step("The audit log lists its twenty tries and no others", async () => {
      await expect(page.getByTestId("address-filter")).toContainText("203.0.113.50");
      await expect(page.getByTestId("action-filter")).toContainText("user.sign_in_failed");
      await expect(page.getByTestId("audit-row")).toHaveCount(20);
    });
    await step("Audit log in the sidebar drops both filters", async () => {
      await page
        .getByRole("navigation", { name: "Primary" })
        .getByRole("link", { name: "Audit log" })
        .click();
      await expect(page).toHaveURL(/\/audit$/);
      await expect(page.getByTestId("audit-row").filter({ hasText: "admin.signed_in" })).not.toHaveCount(0);
      await expect(page.getByTestId("address-filter")).not.toContainText("203.0.113.50");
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

test(
  "an open dashboard says when its numbers can't be refreshed",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "The dashboard reads its numbers again every minute. Here that read is made to fail: the numbers stay, with a note that they may be old. Try again takes the note away once the server answers.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("fay");
    const note = page.getByText("These numbers may be old.");
    await step("A minute passes, and the server doesn't answer", async () => {
      await page.clock.install();
      await openAs(page, root, "/dashboard");
      await expect(tile(page, "Active users")).toContainText("of users");
      await expect(note).toHaveCount(0);
      await page.route("**/api/v1/admin/overview", (route) => route.abort());
      await page.clock.runFor(61_000);
      await expect(note).toBeVisible();
      await expect(tile(page, "Active users")).toContainText("of users");
    });
    await step("Try again once it works", async () => {
      await page.unroute("**/api/v1/admin/overview");
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(note).toHaveCount(0);
    });
  },
);

/** Today's bar in the Sign-ins panel, read the way a keyboard user gets it. */
async function today(page: Page): Promise<{ signedIn: number; failed: number }> {
  const days = page.getByTestId("chart-days");
  await days.focus();
  const text = (await days.getAttribute("aria-valuetext")) ?? "";
  const numbers = text.match(/: ([\d,]+) signed in, ([\d,]+) failed$/);
  expect(numbers, `the chart reads "${text}"`).not.toBeNull();
  const count = (index: number) => Number(numbers![index]!.replace(/,/g, ""));
  return { signedIn: count(1), failed: count(2) };
}

test(
  "the Sign-ins panel counts today's sign-ins and failures",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "Dee signs in once and types a wrong password twice. Today's bar on the dashboard goes up by one sign-in and two failures. The arrow keys move to the day before, which has no records because the server is new.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    const dee = await app.user("dee");
    const card = page.getByTestId("sign-ins-card");
    let before = { signedIn: 0, failed: 0 };
    await step("Read today's bar", async () => {
      await openAs(page, root, "/dashboard");
      before = await today(page);
    });
    await step("Dee signs in once and fails twice", async () => {
      const login = (password: string) =>
        app.api.post("/auth/login", { email: dee.email, password }, { record: false });
      expect((await login(PASSWORD)).message).toBe("SIGNED_IN");
      await login("not Dee's password");
      await login("not Dee's password");
      await page.reload();
    });
    await step("Today's bar has one more sign-in and two more failures", async () => {
      await expect(card.getByTestId("sign-in-methods")).toContainText("Password");
      expect(await today(page)).toEqual({
        signedIn: before.signedIn + 1,
        failed: before.failed + 2,
      });
    });
    await step("The day before has no records", async () => {
      await page.keyboard.press("ArrowLeft");
      await expect(card.getByTestId("chart-tooltip")).toContainText("No records");
    });
    await step("A mouse shows the same numbers, and takes them away again", async () => {
      const box = (await page.getByTestId("chart-days").boundingBox())!;
      await page.mouse.move(box.x + box.width - 5, box.y + 40);
      await expect(card.getByTestId("chart-tooltip")).toContainText(
        new RegExp(`Signed in\\s*${before.signedIn + 1}\\s*Failed\\s*${before.failed + 2}$`),
      );
      await page.mouse.move(0, 0);
      await expect(card.getByTestId("chart-tooltip")).toHaveCount(0);
    });
  },
);

test(
  "a range that can't be loaded leaves the rest of the dashboard alone",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "The request for 30 days is made to fail. Only the Sign-ins panel shows the error; the totals stay. Try again loads the 30 days once the server answers.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("eli");
    const card = page.getByTestId("sign-ins-card");
    await step("Switch to 30 days while that request fails", async () => {
      await openAs(page, root, "/dashboard");
      await expect(card.getByTestId("sign-in-methods")).toBeVisible();
      await page.route("**/overview/sign-ins?range=30d*", (route) => route.abort());
      await card.getByRole("radio", { name: "30 days" }).click();
      await expect(card.getByRole("alert")).toContainText("Couldn't load sign-ins");
      await expect(tile(page, "Active users")).toContainText("of users");
    });
    await step("Try again once it works", async () => {
      await page.unroute("**/overview/sign-ins?range=30d*");
      await card.getByRole("button", { name: "Try again" }).click();
      await expect(card.getByTestId("sign-in-methods")).toBeVisible();
      await expect(card.getByRole("table").getByRole("rowheader")).toHaveCount(30);
    });
  },
);

test(
  "the chart keeps a focus ring when Escape closes its numbers",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "Tab reaches the chart and shows the numbers of today. Escape closes them, and the ring around the chart still shows where the keyboard is.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("hal");
    const card = page.getByTestId("sign-ins-card");
    const chart = page.getByTestId("chart-days");
    await step("Tab to the chart", async () => {
      await openAs(page, root, "/dashboard");
      await expect(chart).toBeVisible();
      await card.getByRole("link", { name: "All activity" }).focus();
      await page.keyboard.press("Tab");
      await expect(chart).toBeFocused();
      await expect(card.getByTestId("chart-tooltip")).toBeVisible();
    });
    await step("Escape closes the numbers and leaves the ring", async () => {
      await page.keyboard.press("Escape");
      await expect(card.getByTestId("chart-tooltip")).toHaveCount(0);
      await expect(chart).toBeFocused();
      await expect(chart).not.toHaveCSS("outline-style", "none");
    });
  },
);

test(
  "the Sign-ins panel says since when nobody has signed in",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "The answer of the server is replaced to show two weeks that are hard to make for real. In one nothing happened and the audit log starts halfway, so the panel names that day. In the other every try failed, so the chart shows and How people sign in says nobody did.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("ida");
    const card = page.getByTestId("sign-ins-card");
    const week = Array.from({ length: 7 }, (_, index) => ({
      start: `2026-12-${18 + index}`,
      signedIn: 0,
      failed: 0,
    }));
    const answer = async (changes: Record<string, unknown>) => {
      await page.unroute("**/overview/sign-ins?*");
      await page.route("**/overview/sign-ins?*", async (route) => {
        const real = await route.fetch();
        const body = await real.json();
        await route.fulfill({
          response: real,
          json: {
            ...body,
            data: { ...body.data, bars: week, signedIn: 0, failed: 0, methods: [], ...changes },
          },
        });
      });
    };
    await step("Nothing happened since the records start", async () => {
      await answer({ recordsFrom: "2026-12-20T12:00:00Z" });
      await openAs(page, root, "/dashboard");
      await expect(card).toContainText(/No sign-ins since December 20(, 2026)?\.\s+There are no records before that\./);
    });
    await step("Every try failed", async () => {
      await answer({ failed: 4, recordsFrom: "2026-01-05T12:00:00Z" });
      await page.reload();
      await expect(card.getByTestId("sign-in-methods")).toContainText("No successful sign-ins in the last 7 days.");
    });
  },
);

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test(
    "the numbers of a day go away when a finger taps elsewhere or scrolls",
    {
      tag: ["@dashboard", "@console"],
      annotation: about(
        "A finger slides along the chart and lifts, and the numbers of that day stay up to read. A tap on the page's title closes them. A finger that starts on the chart to scroll the page doesn't leave them behind either.",
      ),
    },
    async ({ page }) => {
      const root = await app.root();
      await app.user("jan");
      const tooltip = page.getByTestId("chart-tooltip");
      await page.setViewportSize({ width: 390, height: 600 });
      await openAs(page, root, "/dashboard");
      await page.getByTestId("chart-days").scrollIntoViewIfNeeded();
      const chart = page.getByTestId("chart-days");
      await step("Slide along the chart, and the numbers stay", async () => {
        await slideFinger(chart, 60, 0);
        await expect(tooltip).toBeVisible();
      });
      await step("Tap somewhere else", async () => {
        await page.getByTestId("sign-ins-card").getByRole("heading", { name: "Sign-ins" }).tap();
        await expect(tooltip).toHaveCount(0);
      });
      await step("Scroll the page with a finger on the chart", async () => {
        const before = await page.evaluate(() => scrollY);
        await slideFinger(chart, 0, -120);
        await expect.poll(() => page.evaluate(() => scrollY)).not.toBe(before);
        await expect(tooltip).toHaveCount(0);
      });
    },
  );
});

test(
  "Needs attention says how many warnings it leaves out",
  {
    tag: ["@dashboard", "@console"],
    annotation: about(
      "The server lists three warnings of a kind and says how many there are. Its answer is replaced here with three of five locked admins. The panel counts five, and a line under the three says two more are locked.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("kim");
    await page.route("**/api/v1/admin/overview", async (route) => {
      const real = await route.fetch();
      const body = await real.json();
      const attention = ["ana", "bo", "cy"].map((name) => ({
        kind: "admin_locked",
        email: `${name}@example.com`,
        attempts: 5,
        unlocksAt: new Date(Date.now() + 600_000).toISOString(),
      }));
      const none = Object.keys(body.data.attentionTotals).map((kind) => [kind, 0]);
      const attentionTotals = { ...Object.fromEntries(none), adminLocked: 5 };
      await route.fulfill({
        response: real,
        json: { ...body, data: { ...body.data, attention, attentionTotals } },
      });
    });
    await step("The panel lists three of the five and counts the rest", async () => {
      await openAs(page, root, "/dashboard");
      const card = page.getByTestId("attention-card");
      await expect(card.getByTestId("attention-row")).toHaveCount(3);
      await expect(card.getByTestId("attention-more")).toHaveText("2 more locked admins");
      await expect(card).toContainText(/Needs attention\s*5/);
    });
  },
);
