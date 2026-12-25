// Sign-ins over months: how many, how, why they fail, and at what hours.
import type { Page } from "@playwright/test";
import { about, expect, PASSWORD, step, test, useServer } from "../harness/index.ts";
import { openAs, slideFinger } from "../harness/helpers.ts";

const app = useServer();

const login = (email: string, password: string) =>
  app.api.post("/auth/login", { email, password }, { record: false });

/** The sign-ins and failures of the square the keyboard is on. */
async function square(page: Page): Promise<string> {
  const id = await page.getByTestId("hours-grid").getAttribute("aria-activedescendant");
  return (await page.locator(`[id="${id}"]`).getAttribute("aria-label")) ?? "";
}

test(
  "the activity page opens from the dashboard and keeps its range in the address",
  {
    tag: ["@activity", "@dashboard", "@console"],
    annotation: about(
      "All activity on the dashboard's Sign-ins panel opens Sign-in activity on 3 months, with a bar for each week. Picking 12 months shows a bar for each month, and a reload stays there. The sidebar keeps Dashboard marked and the breadcrumb leads back.",
    ),
  },
  async ({ page }) => {
    const sam = await app.admin("sam");
    await app.user("ana");
    const table = page.getByTestId("activity-sign-ins").getByRole("table");
    await step("Open it from the dashboard", async () => {
      await openAs(page, sam, "/dashboard");
      await page.getByTestId("sign-ins-card").getByRole("link", { name: "All activity" }).click();
      await expect(page).toHaveURL(/\/dashboard\/sign-ins$/);
      await expect(table.getByRole("rowheader")).toHaveCount(13);
      await expect(
        page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dashboard" }),
      ).toHaveAttribute("aria-current", "page");
    });
    await step("Pick 12 months, and reload", async () => {
      await page.getByRole("radio", { name: "12 months" }).click();
      await expect(table.getByRole("rowheader")).toHaveCount(12);
      await expect(page).toHaveURL(/\?range=12m$/);
      await page.reload();
      await expect(table.getByRole("rowheader")).toHaveCount(12);
      await expect(page.getByRole("radio", { name: "12 months" })).toBeChecked();
    });
    await step("The breadcrumb leads back", async () => {
      await page.getByTestId("breadcrumb").getByRole("link", { name: "Dashboard" }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
    });
  },
);

test(
  "failures show their reasons and the hour they happened in",
  {
    tag: ["@activity", "@console"],
    annotation: about(
      "Too few tries show a line in place of the Busy hours grid. Then Bea signs in 45 times, types a wrong password five times and is locked out, and tries twice more. The page lists both reasons, and the grid marks one hour that the arrow keys and the mouse can read.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    const bea = await app.user("bea");
    const hours = page.getByTestId("busy-hours");
    const grid = page.getByTestId("hours-grid");
    await step("A quiet server has no grid", async () => {
      await openAs(page, root, "/dashboard/sign-ins");
      await expect(hours).toContainText("Too few sign-ins");
      await expect(grid).toHaveCount(0);
    });
    await step("Bea signs in 45 times, then is locked out", async () => {
      for (let batch = 0; batch < 9; batch++) {
        const answers = await Promise.all(
          Array.from({ length: 5 }, () => login(bea.email, PASSWORD)),
        );
        expect(answers.map((answer) => answer.message)).toEqual(Array(5).fill("SIGNED_IN"));
      }
      for (let attempt = 0; attempt < 7; attempt++) await login(bea.email, "not Bea's password");
      await page.reload();
    });
    await step("Both reasons are listed", async () => {
      const reasons = page.getByTestId("activity-reasons");
      await expect(reasons).toContainText(/Wrong password\s*5\s*71%/);
      await expect(reasons).toContainText(/Account locked\s*2\s*29%/);
    });
    await step("The grid is seven rows of 22px with 3px between them", async () => {
      expect((await grid.boundingBox())!.height).toBe(7 * 22 + 6 * 3);
      await grid.focus();
      await expect(page.getByTestId("hours-tooltip")).toBeVisible();
      expect((await grid.boundingBox())!.height).toBe(7 * 22 + 6 * 3);
      await grid.blur();
    });
    await step("The keyboard starts on the busiest hour and moves by hours and days", async () => {
      await grid.focus();
      const busiest = await square(page);
      expect(busiest).toMatch(/^\w+day, \d\d:00 to \d\d:00: \d+ signed in, \d+ failed$/);
      await expect(hours.getByTestId("busiest-hour")).toContainText(busiest.split(": ")[0]!, {
        useInnerText: true,
      });
      for (let hour = 0; hour < 23; hour++) await page.keyboard.press("ArrowLeft");
      for (let day = 0; day < 6; day++) await page.keyboard.press("ArrowUp");
      expect(await square(page)).toMatch(/^Monday, 00:00 to 01:00/);
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowDown");
      expect(await square(page)).toMatch(/^Tuesday, 01:00 to 02:00/);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("hours-tooltip")).toHaveCount(0);
      await expect(grid).not.toHaveCSS("outline-style", "none");
    });
    await step("Failed counts failures, and the mouse shows both numbers", async () => {
      await hours.getByRole("radio", { name: "Failed" }).click();
      const failures = await hours.getByTestId("busiest-hour").innerText();
      const most = failures.match(/(\d+)\s*$/)![1];
      await grid.locator(`[aria-label$=", ${most} failed"]`).hover();
      await expect(page.getByTestId("hours-tooltip")).toContainText(
        new RegExp(`Signed in\\s*\\d+\\s*Failed\\s*${most}$`),
      );
      await page.mouse.move(0, 0);
      await expect(page.getByTestId("hours-tooltip")).toHaveCount(0);
    });
    await step("Audit log opens the failed sign-ins", async () => {
      await page.getByTestId("activity-reasons").getByRole("link", { name: "Audit log" }).click();
      await expect(page).toHaveURL(/\/audit\?action=user\.sign_in_failed$/);
    });
  },
);

test(
  "a range that can't be loaded can be tried again",
  {
    tag: ["@activity", "@console"],
    annotation: about(
      "The request for 6 months is made to fail. The page shows an error in place of the cards and keeps the range picker. Try again loads 6 months once the server answers.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("cal");
    await step("Open 6 months while that request fails", async () => {
      await page.route("**/overview/sign-ins?range=6m*", (route) => route.abort());
      await openAs(page, root, "/dashboard/sign-ins?range=6m");
      await expect(page.getByRole("alert")).toContainText("Couldn't load sign-in activity");
      await expect(page.getByTestId("busy-hours")).toHaveCount(0);
    });
    await step("Try again once it works", async () => {
      await page.unroute("**/overview/sign-ins?range=6m*");
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(
        page.getByTestId("activity-sign-ins").getByRole("table").getByRole("rowheader"),
      ).toHaveCount(26);
    });
  },
);

test(
  "a range the audit log only covers in part says since when it was quiet",
  {
    tag: ["@activity", "@console"],
    annotation: about(
      "The server's answer is replaced with 3 months without a sign-in, in which the audit log starts later than the first week. The page names that day and says there are no records before it.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    await app.user("dee");
    await page.route("**/overview/sign-ins?*", async (route) => {
      const real = await route.fetch();
      const body = await real.json();
      const bars = body.data.bars.map((bar: { start: string }) => ({
        start: bar.start,
        signedIn: 0,
        failed: 0,
      }));
      const recordsFrom = `${bars[5].start}T12:00:00Z`;
      await route.fulfill({
        response: real,
        json: { ...body, data: { ...body.data, bars, signedIn: 0, failed: 0, recordsFrom } },
      });
    });
    await step("The page names the day the records start", async () => {
      await openAs(page, root, "/dashboard/sign-ins");
      await expect(page.getByTestId("activity-sign-ins")).toContainText(
        /No sign-ins since \w+ \d+(, \d+)?\.\s+There are no records before that\./,
      );
    });
  },
);

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test(
    "the numbers of an hour go away when a finger taps elsewhere or scrolls",
    {
      tag: ["@activity", "@console"],
      annotation: about(
        "The server's answer is replaced with enough sign-ins to show the Busy hours grid. A finger slides from the middle of Thursday to 17:00 and lifts, and the numbers of that hour stay up. A tap on the panel's title closes them, and a finger that scrolls the page from the grid leaves none behind.",
      ),
    },
    async ({ page }) => {
      const root = await app.root();
      await app.user("eli");
      await page.route("**/overview/sign-ins?*", async (route) => {
        const real = await route.fetch();
        const body = await real.json();
        const hours = Array.from({ length: 7 * 24 }, (_, index) => ({
          weekday: Math.floor(index / 24) + 1,
          hour: index % 24,
          signedIn: 10,
          failed: 1,
        }));
        await route.fulfill({
          response: real,
          json: { ...body, data: { ...body.data, signedIn: 1680, failed: 168, hours } },
        });
      });
      const grid = page.getByTestId("hours-grid");
      const tooltip = page.getByTestId("hours-tooltip");
      await page.setViewportSize({ width: 390, height: 600 });
      await openAs(page, root, "/dashboard/sign-ins");
      await grid.evaluate((element) => element.scrollIntoView({ block: "center" }));
      await step("Slide along the grid, and the numbers follow and stay", async () => {
        const width = (await grid.boundingBox())!.width;
        await slideFinger(grid, (width * 5.5) / 24, 0);
        await expect(tooltip).toBeVisible();
        expect(await square(page)).toMatch(/^Thursday, 17:00 to 18:00/);
      });
      await step("Tap somewhere else", async () => {
        await page.getByTestId("busy-hours").getByRole("heading", { name: "Busy hours" }).tap();
        await expect(tooltip).toHaveCount(0);
      });
      await step("Scroll the page with a finger on the grid", async () => {
        const before = await page.evaluate(() => scrollY);
        // The middle of the whole grid is a gap between two hours.
        await slideFinger(grid.locator('[aria-label^="Thursday, 12:00"]'), 0, 120);
        await expect.poll(() => page.evaluate(() => scrollY)).not.toBe(before);
        await expect(tooltip).toHaveCount(0);
      });
    },
  );
});
