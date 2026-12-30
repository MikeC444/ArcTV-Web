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
    // the suggestions' row comes a moment after the others, above them: counting starts once no more rows arrive
    let before = "";
    await expect.poll(async () => { const now = (await rows.evaluateAll((all) => all.map((row) => row.getAttribute("aria-label")))).join("|"); const same = now === before; before = now; return same; }, { intervals: [1000] }).toBe(true);
    await page.keyboard.press("Tab"); // keyboard mode
    await rows.nth(2).locator(".card__surface").first().focus();
    for (const above of [1, 0]) {
      await page.waitForTimeout(600); // the panels and the scroll settle
      await page.keyboard.press("ArrowUp");
      await expect(rows.nth(above).locator(".card__surface:focus")).toHaveCount(1);
    }
    // the streaming services come between the first row and the featured card
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".fan:focus")).toHaveCount(1);
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".hero :focus")).toHaveCount(1);
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".navitem[data-selected='true']")).toBeFocused();
  });

  // The pictures' server does not allow reading them (no CORS header), as Metahub's does not for many titles: there is light all the same.
  const lightAround = async (page: Page, colors: [left: string, right: string]) => {
    const png = Buffer.from(
      await page.evaluate(([left, right]) => {
        const ctx = Object.assign(document.createElement("canvas"), { width: 320, height: 180 }).getContext("2d")!;
        ctx.fillStyle = left;
        ctx.fillRect(0, 0, 160, 180);
        ctx.fillStyle = right;
        ctx.fillRect(160, 0, 160, 180);
        return ctx.canvas.toDataURL("image/png").split(",")[1]!;
      }, colors),
      "base64",
    );
    await page.route("https://pictures.example/**", (route) => route.fulfill({ contentType: "image/png", body: png }));
    await page.route("**/catalog/**", async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { metas?: object[] };
      return route.fulfill({ response, json: { ...json, metas: json.metas?.map((m) => ({ ...m, background: "https://pictures.example/a.png" })) } });
    });
  };
  /** The colour on screen at a spot. */
  const colorAt = async (page: Page, x: number, y: number) => {
    const shot = (await page.screenshot({ clip: { x, y, width: 2, height: 2 } })).toString("base64");
    return page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const ctx = Object.assign(document.createElement("canvas"), { width: 2, height: 2 }).getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }, shot);
  };

  test("the featured card lights the page around it in the colours of each side of its picture", async ({ page }) => {
    await lightAround(page, ["#c02010", "#1030c0"]);
    const account = await newAccount("glow");
    await openSignedIn(page, account);
    await expect(page.locator('.home__light[data-on="true"]')).toHaveCount(1, { timeout: 20_000 });
    await page.waitForTimeout(1600);
    const width = page.viewportSize()!.width;
    const [lr, , lb] = await colorAt(page, 8, 300);
    const [rr, , rb] = await colorAt(page, width - 10, 300);
    expect(lr! - lb!).toBeGreaterThan(30); // red at the left
    expect(rb! - rr!).toBeGreaterThan(30); // blue at the right
  });

  test("a white picture's light stays dark enough for the menu's white text", async ({ page }) => {
    await lightAround(page, ["#fff", "#fff"]);
    const account = await newAccount("glowwhite");
    await openSignedIn(page, account);
    await expect(page.locator('.home__light[data-on="true"]')).toHaveCount(1, { timeout: 20_000 });
    await page.waitForTimeout(1600);
    for (const y of [4, 40]) {
      const color = await colorAt(page, Math.round(page.viewportSize()!.width * 0.25), y);
      expect(Math.min(...color)).toBeGreaterThan(60); // lit
      expect(Math.max(...color)).toBeLessThanOrEqual(118); // white on this grey is 4.5 : 1
    }
  });

  // YouTube itself is never asked: a stand-in for its player answers, playing "good" ids and refusing the others.
  const withTrailers = async (page: Page, ids: string[]) => {
    const asked: string[] = [];
    await page.route("https://www.youtube-nocookie.com/**", (route) => {
      const id = new URL(route.request().url()).pathname.split("/").pop()!;
      asked.push(id);
      const body = `<body style="background:#0a0">trailer<script>
        const say = (o) => parent.postMessage(JSON.stringify(o), "*"); window.got = []; window.at = 0; window.on = true;
        const state = (s) => { on = s === 1; say({ event: "infoDelivery", info: { playerState: s } }); };
        addEventListener("message", (e) => { const m = JSON.parse(e.data); got.push(m.func || m.event); if (m.func === "pauseVideo") state(2); if (m.func === "playVideo") state(1); if (m.func === "seekTo") at = m.args[0]; if (m.event !== "listening" || window.told) return; window.told = true;
          if (${JSON.stringify(id.startsWith("good"))}) { say({ event: "infoDelivery", info: { playerState: 1 } }); setInterval(() => { if (on) say({ event: "infoDelivery", info: { currentTime: at += 0.2 } }); }, 200); }
          else say({ event: "onError", info: 150 }); });</script>`;
      return route.fulfill({ contentType: "text/html", body });
    });
    await page.route("**/catalog/**", async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { metas?: object[] };
      return route.fulfill({ response, json: { ...json, metas: json.metas?.map((m) => ({ ...m, trailerStreams: ids.map((ytId) => ({ ytId })) })) } });
    });
    await page.route("**/meta/movie/**", async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { meta?: object };
      return route.fulfill({ response, json: { ...json, meta: json.meta && { ...json.meta, trailerStreams: ids.map((ytId) => ({ ytId })) } } });
    });
    return asked;
  };

  test("a panel left open plays the title's trailer, silent until asked, and stops when it closes", async ({ page }) => {
    const asked = await withTrailers(page, ["blockedxxxx", "goodxxxxxxx"]);
    const account = await newAccount("trailer");
    await openSignedIn(page, account);
    const card = popular(page).locator(".card").first();
    await card.locator(".card__surface").hover();
    await expect(card).toHaveAttribute("data-open", "true");
    await expect(card.locator('iframe[src*="goodxxxxxxx"]')).toHaveCount(1); // the first one is refused, the second plays
    await page.waitForTimeout(2500);
    await expect(card.locator(".panel__trailer")).toHaveCSS("opacity", "0"); // unseen while YouTube's pause icon is on it
    await expect(card).toHaveAttribute("data-playing", "true");
    expect(asked).toEqual(["blockedxxxx", "goodxxxxxxx"]);
    await expect(card.locator(".panel__trailer")).toHaveCSS("opacity", "1");
    const player = page.frames().find((f) => f.url().includes("goodxxxxxxx"))!;
    expect(player.url()).toContain("mute=1");
    expect(await player.evaluate("got")).not.toContain("unMute");

    await card.getByRole("button", { name: "Turn the trailer's sound on" }).click();
    await expect(card.getByRole("button", { name: "Turn the trailer's sound off" })).toBeVisible();
    await expect.poll(() => player.evaluate("got")).toContain("unMute");
    await expect(page).toHaveURL(/\/$/); // the button is not part of the link

    await page.mouse.move(2, 2);
    await expect(page.locator(".panel__trailer")).toHaveCount(0);
  });

  test("a movie's page: the picture has the logo and plays the trailer by itself, and when it is scrolled away or a popup covers it, it waits and then goes on from there", async ({ page }) => {
    const asked = await withTrailers(page, ["goodxxxxxxx"]);
    const account = await newAccount("pagetrailer");
    await openSignedIn(page, account, "/detail/test.arctv.fixture/MOVIE/fxm1");
    const box = page.locator(".dwide__picture");
    await expect(box.locator(".dwide__mark")).toBeVisible();
    await expect(box.locator(".card__img")).toBeVisible();
    await expect(box.locator('iframe[src*="goodxxxxxxx"]')).toHaveCount(1);
    await expect(box.locator(".panel__trailer")).toHaveCSS("opacity", "0"); // unseen while YouTube's pause icon is on it
    await expect(box).toHaveAttribute("data-playing", "true", { timeout: 10_000 });
    await expect(box.locator(".panel__trailer")).toHaveCSS("opacity", "1");
    await expect(box.locator(".dwide__mark")).toHaveCSS("opacity", "0"); // the logo makes way for the trailer
    await expect(page.locator(".dwide__side .dwide__title")).toBeVisible();
    const player = page.frames().find((f) => f.url().includes("goodxxxxxxx"))!;
    expect(await player.evaluate("got")).not.toContain("unMute");
    await box.getByRole("button", { name: "Turn the trailer's sound on" }).click();
    await expect.poll(() => player.evaluate("got")).toContain("unMute");

    await page.getByRole("button", { name: "Download", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(box).not.toHaveAttribute("data-playing");
    await expect(box.locator(".dwide__mark")).toHaveCSS("opacity", "1"); // and is back with the picture
    await expect.poll(() => player.evaluate("on")).toBe(false);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(box).toHaveAttribute("data-playing", "true", { timeout: 10_000 });
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.waitForTimeout(3000); // so that where it was is well past the start
    await expect(box).toHaveAttribute("data-playing", "true");
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" as ScrollBehavior }));
    await expect(box).not.toHaveAttribute("data-playing");
    await expect.poll(() => player.evaluate("on")).toBe(false);
    const stopped = await player.evaluate<number>("at");
    await page.waitForTimeout(1500);
    expect(await player.evaluate("at")).toBe(stopped);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }));
    await expect(box).toHaveAttribute("data-playing", "true", { timeout: 10_000 });
    expect(Math.abs((await player.evaluate<number>("at")) - stopped)).toBeLessThan(1.5); // on screen where it was
    expect(asked).toEqual(["goodxxxxxxx"]); // one and the same player all along
  });

  test("a movie's page plays no trailer when Settings turns them off", async ({ page }) => {
    const asked = await withTrailers(page, ["goodxxxxxxx"]);
    const account = await newAccount("pagequiet");
    await openSignedIn(page, account, "/settings/home-rows");
    await page.getByRole("switch", { name: "Autoplay trailers" }).click();
    await page.goto("/detail/test.arctv.fixture/MOVIE/fxm1");
    await expect(page.locator(".dwide__mark")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(asked).toHaveLength(0);
  });

  test("no trailer when none will play, when Settings turns them off, or for reduced motion", async ({ page }) => {
    const asked = await withTrailers(page, ["blockedxxxx"]);
    const account = await newAccount("notrailer");
    await openSignedIn(page, account);
    const card = popular(page).locator(".card").first();
    await card.locator(".card__surface").hover();
    await expect.poll(() => asked.length).toBe(1);
    await expect(card.locator("iframe")).toHaveCount(0);
    await expect(card.locator(".panel__backdrop")).toBeVisible();
    await expect(card).not.toHaveAttribute("data-playing", "true");

    await page.goto("/settings/home-rows");
    const toggle = page.getByRole("switch", { name: "Autoplay trailers" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await page.goto("/");
    await card.locator(".card__surface").hover();
    await page.waitForTimeout(1800);
    expect(asked).toHaveLength(1);

    await page.goto("/settings/home-rows");
    await toggle.click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await card.locator(".card__surface").hover();
    await page.waitForTimeout(1800);
    expect(asked).toHaveLength(1);
  });
});
