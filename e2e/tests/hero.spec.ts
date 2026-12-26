import { expect, test } from "@playwright/test";
import { ADDON, newAccount, openSignedIn } from "./helpers";

test.describe("home hero", () => {
  test("flicks through its ten titles by itself every few seconds, all of them from the Home rows", async ({ page }) => {
    const account = await newAccount("herofast");
    await openSignedIn(page, account);
    await expect(page.locator(".hero__content h1").first()).toBeVisible({ timeout: 20_000 });
    await page.mouse.move(960, 1060); // below the hero: hovering the hero pauses the show
    const dots = page.locator(".hero__dot");
    await expect(dots).toHaveCount(10);
    await expect(dots.first()).toHaveAttribute("aria-current", "true");
    const started = Date.now();
    await expect(dots.nth(1)).toHaveAttribute("aria-current", "true", { timeout: 9_000 });
    expect(Date.now() - started).toBeLessThan(8_000); // it used to take 9 s per title

    // the ten titles are ones the enabled rows show
    const rowTitles = new Set(await page.locator(".home__rows .row:not(:has(.card[data-cw])) .card__title").allTextContents());
    const heroTitles: string[] = [];
    for (let i = 0; i < 10; i++) {
      await dots.nth(i).click();
      await expect(dots.nth(i)).toHaveAttribute("aria-current", "true");
      await expect(page.locator(".hero__slide")).toHaveCount(1, { timeout: 5_000 });
      heroTitles.push((await page.locator(".hero__content h1").first().textContent()) ?? "");
    }
    for (const title of heroTitles) expect(rowTitles.has(title), `${title} is shown in a Home row`).toBe(true);
  });

  test("the featured card shows only its title and facts until it is hovered or focused, then opens the description and buttons", async ({ page }) => {
    const account = await newAccount("herocard");
    await openSignedIn(page, account);
    const hero = page.locator(".hero");
    await expect(page.locator(".hero__content h1").first()).toBeVisible({ timeout: 20_000 });
    const more = page.locator(".hero__more");
    const height = () => more.evaluate((el) => el.getBoundingClientRect().height);
    await page.mouse.move(960, 1060);
    await expect.poll(height).toBeLessThan(1);
    const cardBefore = (await hero.boundingBox())!;
    const titleBefore = (await page.locator(".hero__content h1").first().boundingBox())!;

    await page.mouse.move(1200, 500);
    await expect.poll(height).toBeGreaterThan(100);
    await expect(more).toHaveCSS("opacity", "1");
    await expect(page.locator(".hero__desc")).toBeVisible();
    expect((await page.locator(".hero__content h1").first().boundingBox())!.y).toBeLessThan(titleBefore.y - 100); // the title moved up to make room
    expect((await hero.boundingBox())!.height).toBe(cardBefore.height); // the page below does not move

    await page.mouse.move(960, 1060);
    await expect.poll(height).toBeLessThan(1);
    await page.locator(".hero__pause").focus(); // keyboard users get it by moving into the card
    await expect.poll(height).toBeGreaterThan(100);
    await page.locator(".hero").hover();
    // round icons, each of which opens to its name; one more press on + and the title is saved
    const info = page.locator(".hero").getByRole("button", { name: "More Info" });
    const width = (b: typeof info) => b.evaluate((el) => Math.round(el.getBoundingClientRect().width / el.getBoundingClientRect().height * 10));
    expect(await width(info)).toBe(10);
    await info.hover();
    await expect.poll(() => width(info)).toBeGreaterThan(20);
    await expect(info.getByText("More Info")).toHaveCSS("opacity", "1");
    const add = page.locator(".hero").getByRole("button", { name: "Add to My List" });
    await add.hover();
    await expect.poll(() => width(info)).toBe(10);
    await add.click();
    await expect(page.locator(".hero").getByRole("button", { name: "Remove from My List" })).toBeVisible();
    await info.click();
    await expect(page).toHaveURL(/\/detail\//);
  });

  test("the streaming-service tiles sit right under the card, their logos above the fold, and open that service", async ({ page }) => {
    const account = await newAccount("servicetiles");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await account.tv.seedContinueWatching({ contentId: "fxm901", title: "CW" });
    await openSignedIn(page, account);
    await expect(page.locator(".hero__content h1").first()).toBeVisible({ timeout: 20_000 });
    const netflix = page.getByRole("link", { name: "Netflix titles" });
    await expect(netflix).toBeVisible();
    await expect(page.locator(".home__rows .row").first()).toHaveAttribute("aria-label", "Streaming services"); // before Continue Watching
    const card = (await page.locator(".hero").boundingBox())!;
    expect((await netflix.boundingBox())!.y).toBeGreaterThan(card.y + card.height);
    for (const logo of await page.locator(".row--streaming .svc__logo img").all()) {
      await expect.poll(async () => (await logo.boundingBox())!.height).toBeGreaterThan(10);
      const box = (await logo.boundingBox())!;
      expect(box.y + box.height).toBeLessThan(1080);
    }
    await netflix.click();
    await expect(page).toHaveURL(/\/streaming\/netflix$/);
  });

  test("exactly six streaming services fit across, before and after the row is scrolled", async ({ page }) => {
    const account = await newAccount("sixservices");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await openSignedIn(page, account);
    const row = page.locator(".row--streaming");
    await expect(row.locator(".card").nth(6)).toBeAttached({ timeout: 20_000 });
    // [how many show at all, how many show whole]
    const showing = () =>
      row.evaluate((el) => {
        const box = el.querySelector(".row__scroller")!.getBoundingClientRect();
        const tiles = Array.from(el.querySelectorAll(".card")).map((tile) => tile.getBoundingClientRect());
        return [tiles.filter((t) => t.right > box.left + 1 && t.left < box.right - 1).length, tiles.filter((t) => t.left > box.left - 1 && t.right < box.right + 1).length];
      });
    await expect.poll(showing).toEqual([6, 6]);
    await row.locator(".row__scroller").evaluate((el) => el.scrollBy({ left: 130 })); // less than one tile
    await expect.poll(() => row.locator(".row__scroller").evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect.poll(showing).toEqual([6, 6]);
  });
});
