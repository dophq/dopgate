import type { Page } from "@playwright/test";
import { about, expect, step, test, useServer } from "../harness/index.ts";
import { openAs } from "../harness/helpers.ts";
import { makeAgent, seeHeading, slowReads } from "./instance.support.ts";

const app = useServer();

/** Moves the keyboard to a menu item and picks it with Enter. */
async function pickByKeyboard(page: Page, item: string) {
  const wanted = page.getByRole("menuitem", { name: item, exact: true });
  await expect(wanted).toBeVisible();
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  const names = await page.getByRole("menuitem").allInnerTexts();
  for (let at = 0; names[at]!.trim() !== item; at += 1) await page.keyboard.press("ArrowDown");
  await expect(wanted).toBeFocused();
  await page.keyboard.press("Enter");
}

test(
  "closing a dialog puts the keyboard back on the button that opened it",
  {
    tag: ["@console", "@admins"],
    annotation: about(
      "Someone who works by keyboard opens a dialog and cancels. Focus is back on the button they came from, so the next Tab goes on from there. It works the same from a button and from a row's menu, where the chosen item is gone by then, and for a click outside the dialog.",
    ),
  },
  async ({ page }) => {
    const sam = await app.admin("sam");
    await openAs(page, await app.root(), "/admins");
    const add = page.getByTestId("new-admin");
    const adding = page.getByRole("dialog", { name: "Add admin" });
    await step("Escape goes back to Add admin", async () => {
      await add.focus();
      await page.keyboard.press("Enter");
      await expect(adding.getByLabel("Email")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(adding).toBeHidden();
      await expect(add).toBeFocused();
    });
    await step("So does a click outside the dialog", async () => {
      await page.keyboard.press("Enter");
      await expect(adding.getByLabel("Email")).toBeFocused();
      await page.mouse.click(5, 5);
      await expect(adding).toBeHidden();
      await expect(add).toBeFocused();
    });
    await step("Cancel goes back to the row's menu button", async () => {
      const actions = page.getByRole("button", { name: `Actions for ${sam.email}` });
      const removing = page.getByRole("dialog", { name: `Remove ${sam.email}?` });
      await actions.focus();
      await page.keyboard.press("Enter");
      await pickByKeyboard(page, "Remove admin");
      await expect(removing).toBeFocused();
      await removing.getByRole("button", { name: "Cancel" }).press("Enter");
      await expect(removing).toBeHidden();
      await expect(actions).toBeFocused();
    });
  },
);

test(
  "a dialog that removes its own button leaves the keyboard on the page",
  {
    tag: ["@console", "@admins"],
    annotation: about(
      "Removing an admin takes the row away, with the menu button that the dialog came from. Focus goes to the page's content instead, and the next Tab reaches its first button and not the sidebar.",
    ),
  },
  async ({ page }) => {
    const sam = await app.admin("sam");
    await openAs(page, await app.root(), "/admins");
    const actions = page.getByRole("button", { name: `Actions for ${sam.email}` });
    await slowReads(page, "/admin/admins");
    await step("Remove Sam by keyboard", async () => {
      await actions.focus();
      await page.keyboard.press("Enter");
      await pickByKeyboard(page, "Remove admin");
      const removing = page.getByRole("dialog", { name: `Remove ${sam.email}?` });
      await expect(removing).toBeFocused();
      await removing.getByRole("button", { name: "Remove", exact: true }).press("Enter");
      await expect(removing).toBeHidden();
      await expect(actions).toHaveCount(0);
    });
    await step("Focus is on the content, and Tab goes on from there", async () => {
      await expect(page.getByRole("main")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByTestId("new-admin")).toBeFocused();
    });
  },
);

test(
  "focus goes back past two dialogs in a row",
  {
    tag: ["@console", "@agents"],
    annotation: about(
      "Regenerating an agent's token asks first and then shows the new token in a second dialog. The second one keeps focus while it is open, and closing it goes back to the button that started it all.",
    ),
  },
  async ({ page }) => {
    const root = await app.root();
    const agent = await makeAgent(root, app.uniq("focus"));
    await openAs(page, root, `/agents/${agent.id}`);
    await seeHeading(page, agent.name);
    const regenerate = page.getByTestId("regenerate-token");
    const token = page.getByRole("dialog", { name: "New token" });
    await step("Regenerate the token by keyboard", async () => {
      await regenerate.focus();
      await page.keyboard.press("Enter");
      const asking = page.getByRole("dialog", { name: `Regenerate the token for ${agent.name}?` });
      // The dialog takes focus a frame after it opens, which would lose the key.
      await expect(asking).toBeFocused();
      await asking.getByRole("button", { name: "Regenerate", exact: true }).press("Enter");
      await expect(token).toBeFocused();
    });
    await step("Done goes back to Regenerate", async () => {
      await token.getByRole("button", { name: "Done" }).press("Enter");
      await expect(token).toBeHidden();
      await expect(regenerate).toBeFocused();
    });
  },
);
