import { expect, test, type Page } from "@playwright/test";
import { newAccount, openSignedIn } from "./helpers";

const choice = (page: Page, name: "Modern" | "Original") => page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: new RegExp(`^${name}`) });
const popular = (page: Page) => page.locator('.home__rows .row[aria-label="Popular"]');

test.describe("Settings → Layout", () => {
  test("the original layout replaces the modern pages everywhere, at once and after a reload, until it is changed back", async ({ page }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "phones have one layout");
    const account = await newAccount("layout");
    await openSignedIn(page, account, "/settings");
    await page.locator(".settings__cat", { hasText: "Layout" }).click();
    await expect(choice(page, "Modern")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".topnav__pill")).toBeVisible();

    await choice(page, "Original").click();
    await expect(choice(page, "Original")).toHaveAttribute("aria-checked", "true");
    await expect(choice(page, "Modern")).toHaveAttribute("aria-checked", "false");
    // the bar changes under the person's eyes: the logo at the left, Search as a word
    await expect(page.locator(".topnav__pill")).toHaveCount(0);
    const nav = page.locator(".topnav__items");
    await expect(nav.getByRole("link", { name: "Search" })).toHaveText("Search");
    expect((await page.locator(".topnav__logo").boundingBox())!.x).toBeLessThan((await nav.boundingBox())!.x);

    // Home: the picture spans the page, and the rows are posters with their names, which stay as they are when pointed at
    await page.goto("/");
    const hero = page.locator(".hero");
    await expect(hero.locator(".hero__actions").first()).toBeVisible();
    const box = (await hero.boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
    expect(box.width).toBe(await page.evaluate(() => document.documentElement.clientWidth));
    const card = popular(page).locator(".card").first();
    await expect(card.locator(".card__title")).toBeVisible();
    const width = (await card.boundingBox())!.width;
    await card.locator(".card__surface").hover();
    await page.waitForTimeout(600);
    expect((await card.boundingBox())!.width).toBeCloseTo(width, 0);
    await expect(page.locator(".panel, .home__glow")).toHaveCount(0);

    // a poster's menu opens in the middle of the window
    await card.locator(".card__surface").click({ button: "right" });
    const menu = page.locator(".cardmenu");
    await expect(menu).toBeVisible();
    await expect.poll(async () => { const b = (await menu.boundingBox())!; return Math.abs(b.x + b.width / 2 - box.width / 2); }).toBeLessThan(2);
    await page.keyboard.press("Escape");

    for (const [path, original, modern] of [["/movies", ".grid", ".wall"], ["/tv", ".grid", ".wall"], ["/my-list", ".page", ".wallpage"], ["/search", '.sbar__input[role="combobox"]', ".searchpage"], ["/detail/test.arctv.fixture/MOVIE/fxm1", ".detail", ".dwide"]] as const) {
      await page.goto(path);
      await expect(page.locator(original).first()).toBeVisible();
      await expect(page.locator(modern)).toHaveCount(0);
    }

    // there are no trailers to switch off in it
    await page.goto("/settings/home-rows");
    await expect(page.getByText("Choose which rows show up on Home")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Autoplay trailers" })).toHaveCount(0);

    await page.goto("/settings/layout");
    await choice(page, "Modern").click();
    await expect(page.locator(".topnav__pill")).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })); // a short window was scrolled to the card, which puts the bar away
    await page.locator(".topnav__items").getByRole("link", { name: "Movies" }).click();
    await expect(page.locator(".wall")).toBeVisible();
    await expect(page.locator('.navitem[data-selected="true"]')).toHaveText("Movies");
    await page.goto("/");
    await expect(page.locator(".hero--card")).toBeVisible();
  });

  test("phones do not offer the choice", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "only phones");
    const account = await newAccount("layoutphone");
    await openSignedIn(page, account, "/settings/layout");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.locator(".settings__cat", { hasText: "Account" })).toBeVisible();
    await expect(page.locator(".settings__cat", { hasText: "Layout" })).toHaveCount(0);
    await expect(page.locator(".topnav--modern")).toHaveCount(0);
  });
});
