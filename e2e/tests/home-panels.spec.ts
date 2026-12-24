import { expect, test, type Page } from "@playwright/test";
import { newAccount, openSignedIn } from "./helpers";

const popular = (page: Page) => page.locator('.home__rows .row[aria-label="Popular"]');

test.describe("Home's rows open a title in place", () => {
  test("hovering a panel widens it at the same height, shows its facts and description, and makes room for them above the next row", async ({ page }) => {
    const account = await newAccount("panels");
    await openSignedIn(page, account);
    const row = popular(page);
    const first = row.locator(".card").nth(0);
    const second = row.locator(".card").nth(1);
    await first.locator(".card__surface").scrollIntoViewIfNeeded();
    const before = (await first.locator(".card__surface").boundingBox())!;
    await expect(row.locator(".panel__info")).toHaveCount(0);

    await first.locator(".card__surface").hover();
    await expect(first).toHaveAttribute("data-open", "true");
    await expect.poll(async () => { const b = (await first.locator(".card__surface").boundingBox())!; return Math.round((b.width / b.height) * 100); }).toBe(178); // 16:9
    const after = (await first.locator(".card__surface").boundingBox())!;
    expect(Math.abs(after.height - before.height)).toBeLessThan(1.5);
    expect(Math.abs(after.x - before.x)).toBeLessThan(1.5);
    await expect(first.locator(".panel__facts")).toContainText(/^(Movie|Show)/);
    await expect(first.locator(".panel__desc")).toBeVisible();
    await expect(first.locator(".panel__backdrop")).toBeVisible();
    // its neighbour moved along, and the text ends above the next row's heading
    expect((await second.boundingBox())!.x).toBeGreaterThan(after.x + after.width);
    const info = (await first.locator(".panel__info").boundingBox())!;
    const nextTop = await row.evaluate((el) => el.nextElementSibling!.getBoundingClientRect().top);
    expect(info.y + info.height).toBeLessThanOrEqual(nextTop + 1);

    // one at a time, and none once the mouse has left
    await second.locator(".card__surface").hover();
    await expect(second).toHaveAttribute("data-open", "true");
    await expect(row.locator(".card[data-open]")).toHaveCount(1);
    await page.mouse.move(2, 2);
    await expect(row.locator(".card[data-open]")).toHaveCount(0);
  });

  test("a panel at the right edge scrolls itself fully into view as it opens", async ({ page }) => {
    const account = await newAccount("paneledge");
    await openSignedIn(page, account);
    const row = popular(page);
    await row.locator(".card__surface").first().scrollIntoViewIfNeeded();
    const last = row.locator(".card").nth(4);
    const box = (await last.locator(".card__surface").boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 80);
    await page.mouse.move(box.x + 30, box.y + 90, { steps: 3 });
    await expect(last).toHaveAttribute("data-open", "true");
    const width = page.viewportSize()!.width;
    await expect.poll(async () => { const b = (await last.locator(".card__surface").boundingBox())!; return b.width > b.height && b.x >= 0 && b.x + b.width <= width; }).toBe(true);
    await expect(row.locator(".card[data-open]")).toHaveCount(1);
  });

  test("arrow keys open each title as it is focused and never land on the row's scroll buttons", async ({ page }) => {
    const account = await newAccount("panelkeys");
    await openSignedIn(page, account);
    const cards = popular(page).locator(".card");
    await page.keyboard.press("Tab"); // keyboard mode
    await cards.first().locator(".card__surface").focus();
    for (let i = 0; i < 7; i++) {
      await expect(cards.nth(i).locator(".card__surface")).toBeFocused();
      await expect(cards.nth(i)).toHaveAttribute("data-open", "true");
      await page.waitForTimeout(450); // the panel and its neighbours settle
      await page.keyboard.press("ArrowRight");
    }
  });

  test("Continue Watching has the same panels, with the progress, the episode and the time left", async ({ page }) => {
    const account = await newAccount("panelcw");
    await account.tv.seedContinueWatching({ contentId: "fxs901", type: "TV_SHOW", title: "Panel Show", season: 2, episode: 4, positionMs: 1_500_000, durationMs: 2_880_000 });
    await openSignedIn(page, account);
    const card = page.locator('.home__rows .card[data-cw="true"].panel').first();
    await expect(card.locator(".panel__episode")).toHaveText("S2 E4");
    await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "52");
    await card.locator(".card__surface").hover();
    await expect(card.locator(".panel__note")).toContainText("S2 E4 · 23m left");
  });

  test("UP climbs the page row by row and only reaches the top bar from the top of it", async ({ page }) => {
    const account = await newAccount("panelup");
    await openSignedIn(page, account);
    const rows = page.locator(".home__rows .row[data-panels]");
    await expect(rows.nth(2)).toBeVisible();
    await page.keyboard.press("Tab"); // keyboard mode
    await rows.nth(2).locator(".card__surface").first().focus();
    for (const above of [1, 0]) {
      await page.waitForTimeout(600); // the panels and the scroll settle
      await page.keyboard.press("ArrowUp");
      await expect(rows.nth(above).locator(".card__surface:focus")).toHaveCount(1);
    }
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".hero :focus")).toHaveCount(1);
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".navitem[data-selected='true']")).toBeFocused();
  });
});
