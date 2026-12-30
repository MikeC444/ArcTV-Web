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

  test("the streaming services are inside the card: pointing at one shows a title of it, pressing it opens its page", async ({ page }) => {
    const account = await newAccount("servicebar");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await account.tv.seedContinueWatching({ contentId: "fxm901", title: "CW" });
    await openSignedIn(page, account);
    await expect(page.locator(".hero__slide .hero__content h1").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".row--streaming")).toHaveCount(0); // no row of its own any more: Continue Watching comes right under the card
    await expect(page.locator(".home__rows .row").first()).toHaveAttribute("aria-label", "Continue Watching");
    const card = (await page.locator(".hero").boundingBox())!;
    const bar = (await page.locator(".svcbar").boundingBox())!;
    expect(bar.y).toBeGreaterThan(card.y);
    expect(bar.y + bar.height).toBeLessThan(card.y + card.height);
    // the title and buttons are clear of the bar
    await page.mouse.move(1200, 400);
    const play = page.locator(".hero__slide").getByRole("button", { name: "Play" });
    await expect.poll(async () => (await play.boundingBox())!.height).toBeGreaterThan(30);
    await expect.poll(async () => { const b = (await play.boundingBox())!; return b.y + b.height < bar.y; }).toBe(true);

    const netflix = page.getByRole("link", { name: "Netflix titles" });
    await netflix.hover();
    await expect(page.getByText("Popular on Netflix")).toBeVisible();
    await expect(netflix).toHaveAttribute("data-on", "true");
    const first = await page.locator(".hero__channel h2").evaluate((el) => el.querySelector("img")?.alt ?? el.textContent);
    // up to its buttons: it stays; off the card: the featured titles are back
    await page.getByRole("link", { name: "Open Netflix" }).hover();
    await page.waitForTimeout(700);
    await expect(page.getByText("Popular on Netflix")).toBeVisible();
    await page.mouse.move(960, 1070);
    await expect(page.locator(".hero__channel")).toHaveCount(0);
    await expect(page.locator(".hero__slide .hero__content h1").first()).toBeVisible();

    // the arrow keys go from the first row to the bar, and on to the title's buttons
    await page.keyboard.press("Tab");
    await page.locator(".home__rows .row .card__surface").first().focus();
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".svcbar__item:focus")).toHaveCount(1);
    await expect(page.locator(".hero__channel")).toBeVisible();
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".hero__channel :focus")).toHaveCount(1);

    // started again, the same service shows another title
    await page.reload();
    await expect(page.locator(".hero__slide .hero__content h1").first()).toBeVisible({ timeout: 20_000 });
    await netflix.hover();
    await expect(page.getByText("Popular on Netflix")).toBeVisible();
    expect(await page.locator(".hero__channel h2").evaluate((el) => el.querySelector("img")?.alt ?? el.textContent)).not.toBe(first);
    await netflix.click();
    await expect(page).toHaveURL(/\/streaming\/netflix$/);
  });

  test("the bar holds the services chosen in Home Rows, all inside it, and scrolls by whole ones when there are many", async ({ page }) => {
    const account = await newAccount("servicechoice");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await openSignedIn(page, account, "/settings/home-rows");
    await page.getByRole("button", { name: /Streaming services/ }).click();
    const row = page.getByRole("switch", { name: "Netflix", exact: true });
    await expect(row).toBeVisible();
    const chosen = await page.locator(".homerow .homerow__toggle[aria-checked='true']").count();
    await row.click();
    await page.goto("/");
    const cells = page.locator(".svcbar__cell");
    await expect(cells).toHaveCount(chosen - 1, { timeout: 20_000 });
    await expect(page.getByRole("link", { name: "Netflix titles" })).toHaveCount(0);
    const showing = () =>
      page.locator(".svcbar__strip").evaluate((el) => {
        const box = el.getBoundingClientRect();
        const all = Array.from(el.children).map((c) => c.getBoundingClientRect());
        return [all.filter((t) => t.right > box.left + 1 && t.left < box.right - 1).length, all.filter((t) => t.left > box.left - 1 && t.right < box.right + 1).length];
      });
    const fit = Math.min(chosen - 1, 10);
    await expect.poll(showing).toEqual([fit, fit]);
    await page.locator(".svcbar__strip").evaluate((el) => el.scrollBy({ left: 90 }));
    await expect.poll(showing).toEqual([fit, fit]);
  });
});
