import { expect, test } from "@playwright/test";
import { newAccount, openSignedIn } from "./helpers";

/** The poster menu stays open when My List, Watched, Like or Not for me is pressed, and the pressed button shows it. */
test("poster menu: My List, Watched, Like and Not for me keep the menu open and show they are on", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1920", "one size is enough");
  const account = await newAccount("stays");
  await openSignedIn(page, account, "/movies");
  await page.locator(".grid .card__surface").first().click({ button: "right" });
  const dialog = page.getByRole("dialog", { name: /Actions for/ });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Add to My List" }).click();
  await expect(dialog).toBeVisible();
  const list = dialog.getByRole("button", { name: "Remove from My List" });
  await expect(list).toHaveAttribute("data-on", "true");
  await expect(list).toContainText("In My List");
  await expect(dialog.getByRole("status")).toHaveText("Added to My List");

  await dialog.getByRole("button", { name: "Like" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove like" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Not for me" }).click(); // switches the Like over
  await expect(dialog.getByRole("button", { name: "Remove “Not for me”" })).toHaveAttribute("data-on", "true");
  await expect(dialog.getByRole("button", { name: "Like" })).toHaveAttribute("data-on", "false");

  await dialog.getByRole("button", { name: "Mark as watched" }).click();
  await expect(dialog.getByRole("button", { name: "Mark as unwatched" })).toHaveAttribute("data-on", "true");
  await dialog.getByRole("button", { name: "Mark as unwatched" }).click(); // pressing again undoes it, still open
  await expect(dialog.getByRole("button", { name: "Mark as watched" })).toHaveAttribute("data-on", "false");
  await expect(dialog).toBeVisible();

  await expect.poll(async () => ((await account.tv.get("/user/feedback?profileId=main")).body?.items ?? []).map((i: { feedback: string }) => i.feedback)).toEqual(["dislike"]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

/** Wider than a phone the menu always starts with a picture, also when the title has no landscape one. */
test("poster menu: the picture, the facts and a white Play at the top; the poster stands in when there is no wide picture", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("mobile"), "phones keep their menu");
  const account = await newAccount("menu-picture");
  await openSignedIn(page, account, "/movies");
  await page.locator(".grid .card__surface").first().click({ button: "right" });
  const dialog = page.getByRole("dialog", { name: /Actions for/ });
  const picture = dialog.locator(".cardmenu__backdrop");
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // once the menu has finished growing in
  await expect.poll(async () => Math.abs((await picture.boundingBox())!.width - (await dialog.boundingBox())!.width)).toBeLessThan(2);
  expect((await picture.boundingBox())!.height).toBeGreaterThan(150);
  await expect(dialog.locator(".cardmenu__facts")).toContainText(/^Movie/);
  await expect(dialog.getByRole("button", { name: "Play" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.keyboard.press("Escape");

  await page.route(/\/(background|bg)\//, (route) => route.abort());
  await page.reload();
  await page.locator(".grid .card__surface").first().click({ button: "right" });
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => /poster/.test(img.src) && img.naturalWidth > 0)).toBe(true);
});

test("poster menu: opens beside its poster, which stays lit, on the side with room, and the page behind stays put", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("mobile"), "phones keep their menu");
  const account = await newAccount("menu-beside");
  await openSignedIn(page, account, "/movies");
  const cards = page.locator(".grid .card__surface");
  await expect(cards.first()).toBeVisible();
  const boxes = await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y })));
  const lastInRow = boxes.filter((b) => Math.abs(b.y - boxes[0]!.y) < 5).length - 1;
  const dialog = page.getByRole("dialog", { name: /Actions for/ });
  for (const [index, side] of [[0, "right"], [lastInRow, "left"]] as const) {
    await cards.nth(index).click({ button: "right" });
    await expect(dialog).toHaveAttribute("data-side", side);
    const gap = async () => {
      const [menu, poster, light] = [(await dialog.boundingBox())!, (await cards.nth(index).boundingBox())!, (await page.locator(".cardmenu__light").boundingBox())!];
      const between = side === "right" ? menu.x - (poster.x + poster.width) : poster.x - (menu.x + menu.width);
      return Math.abs(between - 14) < 2 && Math.abs(light.x - poster.x) < 2 && Math.abs(light.width - poster.width) < 2 && menu.y >= 11 && menu.y + menu.height <= page.viewportSize()!.height - 11;
    };
    await expect.poll(gap).toBe(true);
    const before = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});
