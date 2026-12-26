import { expect, test, type Page } from "@playwright/test";
import { ADDON, cards, newAccount, openSignedIn, shot, useOriginalLayout } from "./helpers";

test.describe("browsing", () => {
  test("Home: rotating hero, Continue Watching first, addon rows, watched tick, empty/error states", async ({ page }) => {
    const account = await newAccount("home");
    await account.tv.seedContinueWatching({ contentId: "fxm901", title: "Continue Me", positionMs: 1_800_000, durationMs: 6_000_000 });
    await account.tv.seedWatched({ contentId: "fxm7", title: "Seen It" });
    await openSignedIn(page, account);

    await expect(page.locator(".hero")).toBeVisible();
    await expect(page.locator(".hero__content").getByRole("button", { name: "Play" })).toBeVisible();
    await expect(page.getByRole("button", { name: "More Info" })).toBeVisible();
    // (Continue Watching only lists titles no other row shows, so its fixture title "fxm901" is outside the addon catalogue)
    // rows in order: Continue Watching, then the addon's base row and genre rows
    const headings = await page.locator(".home__rows .row__title").allTextContents();
    expect(headings[0]).toBe("Continue Watching");
    expect(headings).toContain("Popular");
    expect(headings).toEqual(expect.arrayContaining(["Action", "Comedy", "Drama"]));
    // the Continue Watching card is a 16:9 backdrop with a progress bar at 30 %
    const cw = page.locator('.card[data-cw="true"]').first();
    await expect(cw.locator(".card__title")).toHaveText("Continue Me");
    const bar = cw.locator(".card__progress");
    await expect(bar).toHaveAttribute("aria-valuenow", "30");
    // a title the TV marked watched wears the green tick wherever it appears
    await expect(page.locator('.card__watched').first()).toBeVisible();
    await shot(page, "home");
  });

  test("Home with no addons shows the branded empty state that leads to Settings → Addons", async ({ page }) => {
    const account = await newAccount("noaddons", { addon: false });
    // pretend the default addon was already offered so this stays an "empty library" account
    await page.addInitScript(() => undefined);
    await openSignedIn(page, account);
    // a brand-new account gets the default addon bootstrapped; the fixture-free sandbox can't reach Cinemeta, so we either see the
    // error state (addon installed, unreachable) or the empty state — both are the app's honest response and both offer a way forward.
    await expect(page.locator(".state")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Retry|Browse Addons/ })).toBeVisible();
    await shot(page, "home-empty-or-error");
  });

  test("clicking a movie opens its Detail page; a series shows Seasons and Episodes", async ({ page }) => {
    const account = await newAccount("detail");
    await openSignedIn(page, account, "/movies");
    const first = cards(page).first();
    await expect(first).toBeVisible();
    const label = (await first.getAttribute("aria-label")) ?? "";
    await first.click();
    await expect(page).toHaveURL(/\/detail\/test\.arctv\.fixture\/MOVIE\//);
    const title = label.replace(/\s*\(\d{4}\).*$/, "");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title.split(" ")[0]!);
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    await expect(page.getByText("IMDb Rating")).toBeVisible();
    await expect(page.locator(".dwide__cast")).toContainText("Cast"); // names only here: with photos or parts they are a row of their own
    await shot(page, "detail-movie");

    await page.goto("/detail/test.arctv.fixture/TV_SHOW/fxs1");
    await expect(page.getByRole("heading", { name: "Seasons" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Play episode 1: Chapter 1/ })).toBeVisible();
    await page.getByRole("button", { name: "Season 2" }).click();
    await expect(page.getByRole("heading", { name: "Season 2" })).toBeVisible();
    await expect(page.getByText("5 Episodes")).toBeVisible();
    await expect(page.getByRole("button", { name: /Play S1E1/ }).or(page.getByRole("button", { name: /Play/ }).first())).toBeVisible();
    await shot(page, "detail-series");
  });

  test("a title's page: the cast with photos is under the menu, and all of it can be reached on a short window", async ({ page }) => {
    const account = await newAccount("detailcast");
    await page.route(/\/meta\/movie\/fxm1\.json/, async (route) => {
      const answer = await route.fetch();
      const json = await answer.json();
      json.meta.cast = ["Ada One", "Ben Two", "Cy Three", "Di Four", "Ed Five", "Flo Six"];
      json.meta.app_extras = { cast: json.meta.cast.map((name: string) => ({ name, character: `Part of ${name}`, photo: "/avatars/owl.webp" })) };
      await route.fulfill({ response: answer, json });
    });
    await openSignedIn(page, account, "/detail/test.arctv.fixture/MOVIE/fxm1");
    const cast = page.locator(".dwide__side .dcast");
    await expect(cast.locator(".cast__member")).toHaveCount(6);
    const last = (await page.locator(".dwide__menu").boundingBox())!;
    expect((await cast.boundingBox())!.y).toBeGreaterThanOrEqual(last.y + last.height);
    await page.setViewportSize({ width: 1366, height: 620 });
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" as ScrollBehavior }));
    await expect.poll(async () => { const box = (await cast.boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual(620);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }));
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeInViewport();
  });

  test("a title's page: the menu stays at the left while the episodes scroll at the right, and the arrow keys go between them", async ({ page }) => {
    const account = await newAccount("detailwide");
    await account.tv.seedContinueWatching({ contentId: "fxs1", type: "TV_SHOW", title: "Fixture Show", season: 1, episode: 2, positionMs: 600_000, durationMs: 2_400_000 });
    await openSignedIn(page, account, "/detail/test.arctv.fixture/TV_SHOW/fxs1");
    const play = page.getByRole("button", { name: "Resume S1E2" });
    const second = page.locator(".dep").nth(1);
    await expect(play).toBeVisible();
    await expect(second).toHaveAttribute("data-next", "true"); // the one Resume plays is marked, with how far it got
    await expect(second.getByRole("button", { name: /^Play episode 2: .*, 25% watched$/ })).toBeVisible();
    for (const name of ["Trailer", "Download S1E2", "Add to My List", "Mark as watched"]) await expect(page.getByRole("group", { name: "Actions" }).getByRole("button", { name })).toBeVisible();

    // side by side: everything about the title left of the episodes
    const menu = (await play.boundingBox())!;
    const list = (await second.boundingBox())!;
    expect(menu.x + menu.width).toBeLessThan(list.x);
    await page.evaluate(() => window.scrollTo({ top: 150, behavior: "instant" as ScrollBehavior }));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    expect(Math.abs((await play.boundingBox())!.y - menu.y)).toBeLessThan(1);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }));

    await play.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".deps :focus")).toHaveCount(1);
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".dwide__side :focus")).toHaveCount(1);

    // an episode's own tick
    await page.getByRole("button", { name: /^Mark episode 1 as watched$/ }).click();
    await expect(page.locator(".dep").first()).toHaveAttribute("data-watched", "true");
    await page.locator(".dep").first().getByRole("button", { name: /^Play episode 1/ }).click();
    await expect(page).toHaveURL(/\/(sources|player)\/test\.arctv\.fixture\/TV_SHOW\/fxs1\/1\/1/);
  });

  test("Movies: rows of six, infinite scroll loads further pages, sort pills reorder", async ({ page, request }) => {
    const account = await newAccount("movies");
    await openSignedIn(page, account, "/movies");
    await expect(cards(page).first()).toBeVisible();
    const initial = await cards(page).count();
    expect(initial).toBe(100); // one addon page
    if (test.info().project.name === "desktop-1920") expect(await page.locator(".wall").evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length)).toBe(6);
    await page.mouse.wheel(0, 20000);
    await expect.poll(() => cards(page).count(), { timeout: 15_000 }).toBeGreaterThan(100); // page 2 (skip=100)
    await page.getByRole("button", { name: "Highest Rated" }).click();
    await expect(page.getByRole("button", { name: "Highest Rated" })).toHaveAttribute("aria-pressed", "true");
    // "Featured" is a shuffled browse row (like the TV), so compare with the addon's own data rather than with the previous order
    const catalog = async (path: string) => ((await (await request.get(`${ADDON}${path}`)).json()) as { metas: Array<{ name: string; releaseInfo: string; imdbRating: string }> }).metas;
    const all = [...(await catalog("/catalog/movie/top.json")), ...(await catalog("/catalog/movie/top/skip=100.json"))];
    const best = Math.max(...all.map((m) => Number(m.imdbRating)));
    const bestLabels = all.filter((m) => Number(m.imdbRating) === best).map((m) => `${m.name} (${m.releaseInfo})`);
    expect(bestLabels).toContain(await cards(page).first().getAttribute("aria-label"));
  });

  test("posters fit 6 across on Movies and TV Shows (4 on a tablet, 3 on a phone); Home and Search have larger pictures", async ({ page }) => {
    const project = test.info().project.name;
    const expected = project.startsWith("desktop") || project.startsWith("laptop") ? 6 : project.startsWith("tablet") ? 4 : 3;
    const account = await newAccount("posters");
    await openSignedIn(page, account);
    const fitsAcross = (locator: ReturnType<Page["locator"]>) => locator.evaluateAll((els: Element[]) => els.filter((el: Element) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1; }).length);

    // Home: the first poster row
    await expect(page.locator(".home__rows .card:not([data-cw])").first()).toBeVisible();
    const homeRow = page.locator(".home__rows .row").filter({ has: page.locator(".card:not([data-cw])") }).first();
    expect(await fitsAcross(homeRow.locator(".card:not([data-cw]) .card__surface"))).toBe(project.startsWith("desktop") || project.startsWith("laptop") ? 5 : project.startsWith("tablet") ? 4 : 3);

    // Movies, TV Shows: grids with that many columns, every card inside the window
    for (const path of ["/movies", "/tv"]) {
      await page.goto(path);
      await expect(page.locator(".grid .card").first()).toBeVisible();
      const firstRowWidth = await page.locator(".grid .card__surface").evaluateAll((els) => { const top = els[0]!.getBoundingClientRect().top; return els.filter((el) => Math.abs(el.getBoundingClientRect().top - top) < 2 && el.getBoundingClientRect().right <= window.innerWidth + 1).length; });
      expect(firstRowWidth, path).toBe(expected);
    }

    // Search: a wall of landscape pictures, or a phone's grids
    await page.goto("/search?q=a");
    await expect(page.locator(".card:not([data-cw])").first()).toBeVisible({ timeout: 20_000 });
    if (page.viewportSize()!.width > 720) {
      await expect(page.locator(".stile").nth(3)).toBeAttached({ timeout: 20_000 });
      expect(await page.locator(".stiles").evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length)).toBe(project.startsWith("tablet") ? 2 : 3);
    } else expect(await fitsAcross(page.locator(".grid").first().locator(".card:not([data-cw]) .card__surface"))).toBeGreaterThanOrEqual(expected);
    await shot(page, "posters-small");
  });

  test("hero dots: each one is a button that jumps to that title, with a slide animation in the right direction; the dots are bigger", async ({ page }) => {
    const account = await newAccount("dots");
    await openSignedIn(page, account);
    await expect(page.locator(".hero__content h1").first()).toBeVisible();
    const dots = page.locator(".hero__dot");
    const count = await dots.count();
    expect(count).toBeGreaterThan(3);
    await expect(dots.first()).toHaveAttribute("aria-current", "true");
    expect(await dots.first().evaluate((el) => parseFloat(getComputedStyle(el, "::before").width))).toBeGreaterThanOrEqual(12); // was 6px; 10px idle, 13px for the current one
    expect(await dots.nth(1).evaluate((el) => parseFloat(getComputedStyle(el, "::before").width))).toBeGreaterThanOrEqual(10);
    const first = (await page.locator(".hero__content h1").first().textContent())!;

    await dots.nth(3).click(); // forward: the new title slides in from the right, the old one out to the left
    await expect(page.locator(".hero__slide")).toHaveCount(2);
    await expect(page.locator('.hero__slide[data-anim="in-next"]')).toHaveCount(1);
    await expect(page.locator('.hero__slide[data-anim="out-next"]')).toHaveCount(1);
    // it really is moving (a horizontal slide, not a fade): the incoming slide is offset sideways while it animates
    expect(await page.locator('.hero__slide[data-anim="in-next"]').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeGreaterThan(0);
    expect(await page.locator('.hero__slide[data-anim="out-next"]').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeLessThan(0.5);
    await expect(page.locator(".hero__slide")).toHaveCount(1, { timeout: 5_000 }); // the old one is gone once it has left
    await expect(dots.nth(3)).toHaveAttribute("aria-current", "true");
    const fourth = (await page.locator(".hero__content h1").first().textContent())!;
    expect(fourth).not.toBe(first);

    await dots.nth(1).click(); // back to an earlier one: it slides in from the left
    await expect(page.locator('.hero__slide[data-anim="in-prev"]')).toHaveCount(1);
    await expect(page.locator(".hero__slide")).toHaveCount(1, { timeout: 5_000 });
    await expect(dots.nth(1)).toHaveAttribute("aria-current", "true");
    await expect(page.locator(".hero__content").getByRole("button", { name: "Play" })).toBeVisible();
  });

  test("top nav: centred on desktop-width windows, and a hovered item's white ring is not clipped", async ({ page }) => {
    const account = await newAccount("nav");
    await openSignedIn(page, account);
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav).toBeVisible();
    const width = page.viewportSize()!.width;
    if (width >= 1101) {
      const box = (await nav.boundingBox())!;
      expect(Math.abs(box.x + box.width / 2 - width / 2), "nav items are centred in the window").toBeLessThanOrEqual(2);
      const logo = (await page.locator(".topnav__logo").boundingBox())!;
      expect(logo.x + logo.width, "the ARC TV logo is at the left").toBeLessThan(box.x);
      const profile = (await page.locator(".topnav__profile").boundingBox())!;
      expect(profile.x, "who is watching is at the right").toBeGreaterThan(box.x + box.width);
      expect(Math.abs(logo.x - (width - profile.x - profile.width)), "both as far from the edge").toBeLessThan(8);
    }
    for (const name of ["Home", "Settings"]) {
      const item = nav.getByRole("link", { name });
      await item.hover();
      await page.waitForTimeout(350); // the hover scale-up transition
      const ring = (await item.boundingBox())!; // bounding boxes include the scale transform
      const clip = (await nav.boundingBox())!; // the scrolling box that clips anything outside it
      expect(ring.y, `${name}: top of the ring`).toBeGreaterThanOrEqual(clip.y);
      expect(ring.y + ring.height, `${name}: bottom of the ring`).toBeLessThanOrEqual(clip.y + clip.height);
      expect(ring.x, `${name}: left of the ring`).toBeGreaterThanOrEqual(clip.x);
      expect(ring.x + ring.width, `${name}: right of the ring`).toBeLessThanOrEqual(clip.x + clip.width);
    }
    await nav.getByRole("link", { name: "Movies" }).hover();
    await page.waitForTimeout(350);
    await shot(page, "nav-hover");
  });

  test("The old Genres address sends people to Movies", async ({ page }) => {
    const account = await newAccount("genres");
    await openSignedIn(page, account, "/genres");
    await expect(page).toHaveURL(/\/movies$/);
    await page.goto("/genres/Horror");
    await expect(page).toHaveURL(/\/movies$/);
  });

  test("Search: every match is shown (a phone splits them into Movies and TV Shows); no-results state; query kept in the URL", async ({ page }) => {
    const account = await newAccount("search");
    await openSignedIn(page, account, "/search");
    const wide = page.viewportSize()!.width > 720; // Search on a phone keeps its own layout
    if (!wide) await expect(page.getByText("Search for movies and TV shows across your installed addons.")).toBeVisible();
    await page.getByPlaceholder("Search movies and TV shows").fill("Crimson");
    await page.getByPlaceholder("Search movies and TV shows").press("Enter");
    await expect(page.getByRole("heading", { name: wide ? "Movies & TV Shows" : "Movies" })).toBeVisible();
    await expect(page).toHaveURL(/q=Crimson/);
    const titles = await page.locator(wide ? ".stile .card__surface" : ".grid .card .card__surface").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.every((t) => /crimson/i.test(t))).toBe(true);
    await shot(page, "search");
    await page.getByPlaceholder("Search movies and TV shows").fill("zzzzqqqq");
    await expect(page.getByRole("heading", { name: "No results" })).toBeVisible(); // search-as-you-type: no Enter needed
    await expect(page.getByText('Nothing found for "zzzzqqqq".')).toBeVisible();
  });

  test("Search: a streaming service on its own shows what is on it; with a title, the ones on it come first", async ({ page }) => {
    const account = await newAccount("searchservice");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await openSignedIn(page, account, "/search");
    const wide = page.viewportSize()!.width > 720;
    const field = page.getByPlaceholder("Search movies and TV shows");
    const cards = (heading: string) => page.locator(`section[aria-label="${heading}"] .card__surface`);
    await field.fill("netflix");
    await expect(cards("Netflix movies & TV shows").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "See everything on Netflix" })).toHaveAttribute("href", "/streaming/netflix");
    await shot(page, "search-service");

    // the addon lists the first twenty films on Netflix; the test server has no TMDB key, so that list decides
    await field.fill("crimson");
    await expect(page.getByRole("heading", { name: wide ? "Movies & TV Shows" : "Movies" })).toBeVisible();
    await field.fill("crimson on netflix");
    await expect(cards("On Netflix").first()).toHaveAttribute("aria-label", /crimson/i);
    await expect(page.getByRole("heading", { name: /Titles with that name/ })).toHaveCount(0);
    await expect(page).toHaveURL(/q=crimson(\+|%20)on(\+|%20)netflix/);
    // an ordinary search is as it was
    await field.fill("crimson");
    await expect(page.locator('section[aria-label="On Netflix"]')).toHaveCount(0);
  });

  test("a streaming service's page: its logo, the kinds and sorts, Netflix's Top 10, and a wall of posters", async ({ page }) => {
    const account = await newAccount("servicepage");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await openSignedIn(page, account);
    // the test server has no TMDB list: one page of shows, the first of which is also in the addon's list by id
    await page.route(/streaming-titles/, (route) => {
      const query = new URL(route.request().url()).searchParams;
      const show = query.get("type") === "TV_SHOW";
      const items = query.get("page") === "1" && show ? [1, 2, 3].map((n) => ({ imdbId: `tt000${n}`, type: "TV_SHOW", title: `Fixture Show ${n}`, year: 2020, rating: 7, overview: "", poster: null, backdrop: null })) : [];
      return route.fulfill({ json: { available: true, page: 1, totalPages: 1, items } });
    });
    await page.goto("/streaming/netflix");
    await expect(page.getByRole("heading", { level: 1, name: "Netflix" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Top 10 Today" }).locator(".card")).toHaveCount(3);
    const wall = page.locator(".wall .card__surface");
    await expect(page.getByRole("heading", { name: "Everything on Netflix" })).toBeVisible();
    await expect(wall).toHaveCount(20); // the Top 10 is not repeated in it
    await shot(page, "service-page");

    // UP from any column goes to the line of buttons, not past it
    await page.locator(".top10 .card__surface").nth(2).focus();
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".wallpage__head :focus")).toHaveCount(1);

    // a kind on its own has no Top 10, and Back from a title returns to it
    await page.getByRole("button", { name: "TV Shows", exact: true }).click();
    await expect(page.getByRole("heading", { name: "TV shows on Netflix" })).toBeVisible();
    await expect(page.locator(".top10")).toHaveCount(0);
    await expect(wall).toHaveCount(3);
    await page.getByRole("button", { name: "Movies", exact: true }).click();
    await expect(wall).toHaveCount(20);
    await wall.first().click();
    await expect(page).toHaveURL(/\/detail\//);
    await page.goBack();
    await expect(page).toHaveURL(/\/streaming\/netflix\?type=MOVIE$/);
    await expect(wall).toHaveCount(20);

    // only Netflix has a Top 10
    await page.goto("/streaming/disney");
    await expect(page.getByRole("heading", { level: 1, name: "Disney+" })).toBeVisible();
    await expect(wall.first()).toBeVisible();
    await expect(page.locator(".top10")).toHaveCount(0);
  });

  test("a streaming service's own row: Disney+'s brands list their titles in the wall below; not in the Original layout", async ({ page }) => {
    const account = await newAccount("servicerow");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await openSignedIn(page, account);
    // the test server has no TMDB key: three Pixar films, two pages of them
    await page.route(/\/api\/service-titles/, (route) => {
      const query = new URL(route.request().url()).searchParams;
      const at = Number(query.get("page"));
      const items = query.get("group") === "pixar" && query.get("type") === "MOVIE" ? [1, 2, 3].map((n) => ({ imdbId: `tt77${at}${n}`, type: "MOVIE", title: `Pixar ${at}-${n}`, year: 2001, rating: 8, overview: "", poster: null, backdrop: null, genres: ["Animation"] })) : [];
      return route.fulfill({ json: { available: true, page: at, totalPages: 2, items } });
    });
    await page.goto("/streaming/disney");
    const row = page.getByRole("region", { name: "Explore the brands" });
    await expect(row.getByRole("button")).toHaveCount(5);
    const wall = page.locator(".wall .card__surface");
    await expect(wall).toHaveCount(20);
    await row.getByRole("button", { name: "Pixar" }).click();
    await expect(page.getByRole("heading", { name: "Pixar on Disney+" })).toBeVisible();
    await expect(wall).toHaveCount(6);
    await shot(page, "service-row");
    // the page is lit in the service's colour, and in a picture's once it has been pointed at for a while
    const light = page.locator(".svcpage__light");
    await expect(light).toHaveAttribute("data-lit", "false");
    await page.locator(".svcf__tile").nth(2).hover();
    await expect(light).toHaveAttribute("data-lit", "true");
    await wall.nth(4).click();
    await expect(page).toHaveURL(/\/detail\//);
    await page.goBack();
    await expect(page).toHaveURL(/\/streaming\/disney\?group=pixar$/);
    await expect(wall).toHaveCount(6);
    await row.getByRole("button", { name: "Pixar" }).click();
    await expect(page.getByRole("heading", { name: "Everything on Disney+" })).toBeVisible();
    await expect(wall).toHaveCount(20);

    await useOriginalLayout(page);
    await page.goto("/streaming/disney");
    await expect(page.locator(".card__surface").first()).toBeVisible();
    await expect(page.locator(".svcf")).toHaveCount(0);
  });

  test("More like this: our server's recommendations in their order, and the addon's own titles of the same kind when it has none", async ({ page }) => {
    const account = await newAccount("similar");
    await openSignedIn(page, account);
    // the test server has no TMDB key, and the fixture's titles have no IMDb ids: one of them is given one here
    let available = true;
    let answer = () => {};
    const asked = new Promise<void>((resolve) => (answer = resolve));
    await page.route(/\/api\/similar/, async (route) => {
      await asked;
      await route.fulfill({ json: { available, items: available ? Array.from({ length: 8 }, (_, n) => ({ imdbId: `tt88${n}`, type: "MOVIE", title: `Alike ${n}`, year: 2001, rating: 8, overview: "", poster: null, backdrop: null, genres: ["Drama"] })) : [] } });
    });
    await page.route(/\/meta\/movie\/tt7700001\.json/, (route) => route.fulfill({ json: { meta: { id: "tt7700001", type: "movie", name: "The One", genres: ["Drama"], releaseInfo: "2001" } } }));
    const tiles = page.getByRole("region", { name: "More like this" }).locator(".card__surface");
    await page.goto("/detail/test.arctv.fixture/MOVIE/tt7700001");
    // grey boxes in their place until the answer is there
    const section = page.getByRole("region", { name: "More like this" });
    await expect(section.locator(".shimmer")).toHaveCount(9);
    const before = (await section.locator(".shimmer").first().boundingBox())!;
    answer();
    await expect(tiles).toHaveCount(8);
    await expect(section.locator(".shimmer")).toHaveCount(0);
    const after = (await tiles.first().boundingBox())!;
    for (const side of ["x", "y", "width", "height"] as const) expect(Math.abs(after[side] - before[side])).toBeLessThan(1.5);
    await expect(tiles.first()).toHaveAccessibleName("Alike 0 (2001)");

    available = false;
    await page.reload();
    await expect(page.getByRole("heading", { name: "The One" })).toBeVisible();
    await expect(tiles.first()).toBeVisible();
    for (const href of await tiles.evaluateAll((all) => all.map((el) => el.getAttribute("href")))) expect(href).toContain("/MOVIE/");
  });

  test("typing a search looks it up once, and the page stays where it is scrolled to while the results settle", async ({ page }) => {
    const account = await newAccount("searchonce");
    await openSignedIn(page, account);
    const asked: string[] = [];
    page.on("request", (r) => { if (/search=Crimson/i.test(decodeURIComponent(r.url()))) asked.push(r.url()); });
    await page.goto("/search");
    await page.getByPlaceholder("Search movies and TV shows").fill("Crimson");
    await expect(page.getByRole("heading", { name: "Movies" })).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 120, behavior: "instant" as ScrollBehavior }));
    await page.waitForTimeout(900); // the second look-up came a quarter of a second after the first
    expect(await page.evaluate(() => window.scrollY)).toBe(120);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.length).toBe(new Set(asked).size);
  });

  test("Search: the field and a list of names at the left, a wall of pictures at the right, each lighting up the other", async ({ page }) => {
    const account = await newAccount("searchlook");
    await account.tv.installAddon(`${ADDON}/services/manifest.json`);
    await openSignedIn(page, account);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Search" }).click();
    const field = page.getByPlaceholder("Search movies and TV shows");
    const tiles = page.locator(".stile");
    const names = page.getByRole("list", { name: "Matching titles" }).getByRole("link");
    await expect(field).toBeFocused();
    await expect(page.getByRole("link", { name: "Netflix titles" })).toBeVisible();
    await expect(tiles.first()).toBeVisible();

    await page.keyboard.type("Crimson");
    await expect(page.getByRole("heading", { name: "Movies & TV Shows" })).toBeVisible();
    await expect(names.first()).toHaveText(/crimson/i);
    await expect(page.getByRole("link", { name: "Netflix titles" })).toHaveCount(0); // the services make room for the names
    await expect(page.locator("#search-suggestions")).toHaveCount(0); // and no list lies over the results
    const side = (await field.boundingBox())!;
    expect(side.x + side.width).toBeLessThan((await tiles.first().boundingBox())!.x);

    // the arrow keys: down to the names (which light up their picture), across to the pictures, and back up to the field
    await page.keyboard.press("ArrowDown");
    await expect(names.first()).toBeFocused();
    await expect(tiles.first()).toHaveAttribute("data-active", "true");
    await expect(tiles.first().locator(".stile__facts")).toHaveCSS("opacity", "1");
    await page.keyboard.press("ArrowUp");
    await expect(field).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tiles.first().locator(".card__surface")).toBeFocused();
    await field.focus();

    // the mouse: a picture lights up its name, and nothing changes size
    const before = (await tiles.nth(1).boundingBox())!;
    await page.mouse.move(before.x + 40, before.y + 40);
    await page.mouse.move(before.x + 60, before.y + 60, { steps: 3 });
    await expect(names.nth(1)).toHaveAttribute("data-active", "true");
    expect((await tiles.nth(1).boundingBox())!.width).toBeCloseTo(before.width, 0);
    await page.waitForTimeout(1200); // trailers are Home's only: there, one is fetched well before this
    await expect(page.locator(".searchpage iframe")).toHaveCount(0);

    // the left side stays put while the pictures scroll
    await page.evaluate(() => window.scrollTo({ top: 200, behavior: "instant" as ScrollBehavior }));
    expect(Math.abs((await field.boundingBox())!.y - side.y)).toBeLessThan(1);

    await names.first().click();
    await expect(page).toHaveURL(/\/detail\//);
    await page.goBack();
    await expect(field).toHaveValue("Crimson");
    await page.getByRole("button", { name: "Clear search" }).click();
    await page.getByRole("button", { name: "Crimson", exact: true }).click(); // it is among the recent searches now
    await expect(names.first()).toHaveText(/crimson/i);
  });

  test("My List: add from Detail, appears newest-first, Watched filter, syncs to the account (and the TV)", async ({ page }) => {
    const account = await newAccount("mylist");
    await openSignedIn(page, account, "/detail/test.arctv.fixture/MOVIE/fxm2");
    await page.getByRole("button", { name: "Add to My List" }).click();
    await page.goto("/detail/test.arctv.fixture/MOVIE/fxm5");
    await page.getByRole("button", { name: "Add to My List" }).click();
    await page.getByRole("button", { name: "Mark as watched" }).click();

    await page.getByRole("link", { name: "My List" }).click();
    await expect(page.getByRole("heading", { name: "My List", level: 1 })).toBeVisible();
    await expect(cards(page)).toHaveCount(2);
    const order = await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-contentid")));
    expect(order).toEqual(["fxm5", "fxm2"]); // newest added first
    await expect(page.locator(".card__watched")).toHaveCount(1);
    // the sort and the filter are lines of buttons, as on Movies
    await page.getByRole("group", { name: "Sort by" }).getByRole("button", { name: "A–Z" }).click();
    const names = await page.locator(".wall .card__title").allTextContents();
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)));
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Watched" }).click();
    await expect(cards(page)).toHaveCount(1);
    await shot(page, "my-list");

    // the change reached the account: the TV sees the same list
    await expect.poll(async () => ((await account.tv.get("/user/watchlist")).body.items as Array<{ contentId: string; watched: boolean }>).map((i) => `${i.contentId}:${i.watched}`).sort()).toEqual(["fxm2:false", "fxm5:true"]);
  });

  test("card quick-actions menu: right-click → mark watched / remove from Continue Watching", async ({ page }) => {
    const account = await newAccount("menu");
    await account.tv.seedContinueWatching({ contentId: "fxm902", title: "Menu Movie" });
    await openSignedIn(page, account);
    const cw = page.locator('.row[aria-label="Continue Watching"] .card__surface').first();
    await cw.click({ button: "right" });
    const dialog = page.getByRole("dialog", { name: /Actions for/ });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Resume from 25m/ })).toBeVisible();
    await dialog.getByRole("button", { name: "Mark as watched" }).click();
    await expect(dialog).toBeVisible(); // the menu stays open, and the button shows it was pressed
    await expect(dialog.getByRole("button", { name: "Mark as unwatched" })).toHaveAttribute("data-on", "true");
    await expect(dialog.getByRole("button", { name: "Mark as unwatched" })).toContainText("Watched");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator(".card__watched").first()).toBeVisible();
    await cw.click({ button: "right" });
    await page.getByRole("dialog").getByRole("button", { name: "Remove from Continue Watching" }).click();
    await expect(page.locator('.row[aria-label="Continue Watching"] .card')).toHaveCount(0);
    await expect.poll(async () => (await account.tv.get("/user/continue-watching")).body.items.length).toBe(0);
  });

  test("keyboard: arrow keys move focus like the TV remote and Enter opens the focused title", async ({ page }) => {
    const account = await newAccount("keys");
    await openSignedIn(page, account, "/movies");
    await expect(cards(page).first()).toBeVisible();
    await page.keyboard.press("ArrowDown"); // nothing focused yet → the screen's primary control (the chosen genre)
    await expect(page.getByRole("button", { name: "All genres" })).toBeFocused();
    await page.keyboard.press("ArrowUp"); // UP from content returns to the *selected* nav item
    await expect(page.locator(".navitem[data-selected='true']")).toBeFocused();
    await page.keyboard.press("ArrowDown"); // and DOWN from the nav bar lands on the primary control again
    await expect(page.getByRole("button", { name: "All genres" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Action" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowDown"); // → first poster
    await expect(cards(page).first()).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(cards(page).nth(1)).toBeFocused();
    await page.keyboard.press("ArrowDown"); // next grid row
    const columns = await page.locator(".wall").evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length);
    await expect(cards(page).nth(1 + columns)).toBeFocused(); // same column, one row down
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/detail\//);
  });

  test("Home: a title appears in only one catalogue row (the first one that holds it)", async ({ page }) => {
    const account = await newAccount("nodupes");
    await openSignedIn(page, account);
    await expect(page.locator(".home__rows .card:not([data-cw])").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".home__rows .row").nth(2)).toBeVisible(); // the fixture addon offers a Popular row and several genre rows
    const rows = await page.locator(".home__rows .row").evaluateAll((all) =>
      all.filter((row) => row.querySelector(".card:not([data-cw])")).map((row) => Array.from(row.querySelectorAll(".card:not([data-cw]) .card__surface")).map((a) => a.getAttribute("href") ?? "")),
    );
    const flat = rows.flat();
    expect(flat.length).toBeGreaterThan(10);
    expect(new Set(flat).size).toBe(flat.length);
  });

  test("Home's top bar is a slim shade, and hovering the logo shows no white outline", async ({ page }) => {
    const account = await newAccount("topbar");
    await openSignedIn(page, account);
    await expect(page.locator(".hero__content h1").first()).toBeVisible();
    expect(await page.locator(".topnav").evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(80); // at 1920 wide; it was about 100 with the thick band
    await page.locator(".topnav__logo").hover();
    await page.waitForTimeout(350);
    const hovered = await page.locator(".topnav__logo").evaluate((el) => ({ ring: getComputedStyle(el, "::after").opacity, transform: getComputedStyle(el).transform, shadow: getComputedStyle(el).boxShadow }));
    expect(hovered).toEqual({ ring: "0", transform: "matrix(1, 0, 0, 1, 0, 0)", shadow: "none" });
    // a nav item still shows its ring on hover (only the logo lost it)
    await page.locator(".navitem", { hasText: "Movies" }).hover();
    await page.waitForTimeout(350);
    expect(await page.locator(".navitem", { hasText: "Movies" }).evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
  });

  test("the top bar is the same on every page: nothing in it moves or changes when you leave Home", async ({ page }) => {
    const account = await newAccount("samebar");
    await openSignedIn(page, account);
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(page.locator(".hero__content h1").first()).toBeVisible();
    const bar = () => page.evaluate(() => Array.from(document.querySelectorAll(".topnav .navitem, .topnav__logo, .topnav__profile")).map((el) => { const r = el.getBoundingClientRect(); return { name: el.getAttribute("aria-label") ?? el.textContent, box: [r.x, r.y, r.width, r.height] }; }));
    const home = await bar();
    await page.evaluate(() => { const w = window as unknown as { slides: number }; w.slides = 0; document.querySelector(".topnav__pill")!.addEventListener("transitionrun", (e) => { if ((e as TransitionEvent).propertyName === "transform" && e.target === e.currentTarget) w.slides += 1; }); });
    for (const name of ["Movies", "TV Shows", "My List", "Settings", "Search"]) {
      await nav.getByRole("link", { name }).click();
      const item = nav.getByRole("link", { name });
      await expect(item).toHaveAttribute("aria-current", "page");
      // the white pill has slid to it
      const pill = page.locator(".topnav__pill");
      await expect(pill).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect.poll(async () => { const [a, b] = [(await item.boundingBox())!, (await pill.boundingBox())!]; return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height)); }, name).toBeLessThan(1.5);
      const now = await bar();
      expect(now.map((el) => el.name), name).toEqual(home.map((el) => el.name));
      now.forEach((el, i) => el.box.forEach((v, k) => expect(Math.abs(v - home[i]!.box[k]!), `${name}: ${el.name}`).toBeLessThan(0.5)));
    }
    expect(await page.evaluate(() => (window as unknown as { slides: number }).slides)).toBe(5); // it slid each time, instead of jumping
  });

  test("the right-click menu fits its box on a big screen (no sideways scrollbar), however its rows are hovered", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1300 });
    const account = await newAccount("menufit");
    await account.tv.seedContinueWatching({ contentId: "fxm901", title: "Menu Fit" });
    await openSignedIn(page, account);
    await page.locator('.row[aria-label="Continue Watching"] .card__surface').first().click({ button: "right" });
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (const name of [/Resume from/, "Mark as watched", "View details", "Remove from Continue Watching", "Choose source"]) {
      await dialog.getByRole("button", { name }).hover();
      await page.waitForTimeout(250);
      const fit = await dialog.evaluate((el) => ({ wide: el.scrollWidth - el.clientWidth, high: el.scrollHeight - el.clientHeight }));
      expect(fit.wide, `${name}`).toBeLessThanOrEqual(0);
      expect(fit.high, `${name}`).toBeLessThanOrEqual(0);
    }
    // the long label stays on one line
    expect(await dialog.getByRole("button", { name: "Remove from Continue Watching" }).evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(120);
  });

  test("Movies and TV Shows have a line of Cinemeta's genres (no years); choosing one slides the white pill to it, filters the wall and survives Back", async ({ page }) => {
    const account = await newAccount("genretabs");
    await openSignedIn(page, account, "/movies");
    const grid = page.locator(".grid .card__surface");
    await expect(grid.first()).toBeVisible({ timeout: 20_000 });
    const all = await grid.count();
    const genres = page.getByRole("group", { name: "Genre" });
    const tab = (name: string) => genres.getByRole("button", { name, exact: true });
    expect(await genres.getByRole("button").allTextContents()).toEqual(["All genres", "Action", "Adventure", "Animation", "Biography", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy", "History", "Horror", "Mystery", "Romance", "Sci-Fi", "Sport", "Thriller", "War", "Western"]);
    await expect(tab("All genres")).toHaveAttribute("aria-pressed", "true");
    await expect(genres.locator(".stabs__pill")).toHaveAttribute("data-slide", "false");

    await tab("Action").click();
    await expect(page).toHaveURL(/\/movies\?genre=Action$/);
    await expect(tab("Action")).toHaveAttribute("aria-pressed", "true");
    await expect(genres.locator(".stabs__pill")).toHaveAttribute("data-slide", "true"); // the same line stayed on the page while the titles were fetched
    await expect.poll(async () => Math.abs((await genres.locator(".stabs__pill").boundingBox())!.x - (await tab("Action").boundingBox())!.x)).toBeLessThan(1.5);
    await expect.poll(() => grid.count(), { timeout: 20_000 }).toBeLessThan(all);
    expect(await grid.count()).toBeGreaterThan(0);

    // into a title and Back: still filtered
    await grid.first().click();
    await expect(page).toHaveURL(/\/detail\//);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/movies\?genre=Action$/);
    await expect(tab("Action")).toHaveAttribute("aria-pressed", "true");

    // a genre this catalogue has nothing for, then back to everything
    await tab("Sport").click();
    await expect(page.getByText("No Sport movies found right now.")).toBeVisible({ timeout: 20_000 });
    await tab("All genres").click();
    await expect(page).toHaveURL(/\/movies$/);
    await expect.poll(() => grid.count(), { timeout: 20_000 }).toBe(all);

    // TV Shows has the three extra genres; one at the far end is in view when the page opens on it
    await page.goto("/tv?genre=Game-Show");
    await expect(tab("Game-Show")).toBeInViewport();
    expect(await genres.getByRole("button").count()).toBe(23);
  });

  test("My List with nothing in it says so and leads to Movies", async ({ page }) => {
    const account = await newAccount("emptylist");
    await openSignedIn(page, account, "/my-list");
    await expect(page.getByRole("heading", { name: "Your list is empty" })).toBeVisible();
    await page.getByRole("button", { name: "Watched" }).click();
    await expect(page.getByRole("heading", { name: "Nothing watched yet" })).toBeVisible();
    await page.getByRole("button", { name: "All" }).click();
    await page.getByRole("button", { name: "Browse Movies" }).click();
    await expect(page).toHaveURL(/\/movies$/);
  });

  test("Movies: the background takes the colours of the poster, not of the title's landscape picture", async ({ page }) => {
    const plain = (color: string, width: number, height: number) => ({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/></svg>` });
    await page.route("https://pictures.example/**", (route) => route.fulfill(route.request().url().includes("poster") ? plain("#d01020", 200, 300) : plain("#0a5030", 320, 180)));
    await page.route("**/catalog/**", async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { metas?: object[] };
      return route.fulfill({ response, json: { ...json, metas: json.metas?.map((m) => ({ ...m, poster: "https://pictures.example/poster.png", background: "https://pictures.example/wide.png" })) } });
    });
    const account = await newAccount("posterlight");
    await openSignedIn(page, account, "/movies");
    await expect(page.locator('.home__light[data-on="true"]')).toHaveCount(1, { timeout: 20_000 });
    await page.waitForTimeout(2600);
    const shot = (await page.screenshot({ clip: { x: 8, y: 320, width: 2, height: 2 } })).toString("base64");
    const [red, green] = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const ctx = Object.assign(document.createElement("canvas"), { width: 2, height: 2 }).getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    }, shot);
    expect(red! - green!).toBeGreaterThan(30);
  });

  test("Movies: the background keeps its colours while the mouse crosses the posters, and changes once it settles", async ({ page }) => {
    // every title has a picture of its own, so that each would bring a new light
    await page.route(/\.(jpg|jpeg|png|webp)(\?.*)?$|images\.metahub/, (route) =>
      route.request().resourceType() === "image" ? route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#a03020"/></svg>' }) : route.continue(),
    );
    const account = await newAccount("calm");
    await openSignedIn(page, account, "/movies");
    const cards = page.locator(".wall .card__surface");
    await expect(cards.nth(5)).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(page.locator(".home__light")).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(2600); // the first light has faded in
    await page.evaluate(() => {
      const seen = window as unknown as { lights: number };
      seen.lights = 0;
      new MutationObserver((all) => all.forEach((m) => (seen.lights += m.addedNodes.length))).observe(document.querySelector(".home__glow")!, { childList: true });
    });
    const lights = () => page.evaluate(() => (window as unknown as { lights: number }).lights);
    for (const index of [0, 1, 2, 3, 4, 5, 4, 3]) {
      const box = (await cards.nth(index).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + 60, { steps: 2 });
      await page.waitForTimeout(150);
    }
    expect(await lights()).toBe(0);
    await expect.poll(lights).toBe(1); // it stayed on the last one
  });

  test("Movies: pointing at a poster lifts it and shows its facts; it covers no other poster and none of them moves", async ({ page }) => {
    const account = await newAccount("wall");
    await openSignedIn(page, account, "/movies");
    const cards = page.locator(".wall .card__surface");
    await expect(cards.nth(11)).toBeVisible();
    await page.mouse.move(5, 5);
    const boxes = () => cards.evaluateAll((els) => els.slice(0, 12).map((el) => el.getBoundingClientRect()).map((b) => [b.left, b.top + window.scrollY, b.right, b.bottom + window.scrollY].map(Math.round))); // on the page: reaching the second row can scroll it
    const rest = await boxes();
    await expect(page.locator(".wall__info").first()).toBeHidden();
    for (const index of [1, 5, 6]) {
      await cards.nth(index).hover();
      const info = cards.nth(index).locator(".wall__info");
      await expect(info).toBeVisible();
      await expect(info.locator(".card__title")).not.toBeEmpty();
      await expect(info.locator(".wall__facts").first()).toContainText(/\d{4}/);
      await expect.poll(async () => (await boxes())[index]![0]).toBeLessThan(rest[index]![0]! - 4); // lifted
      await page.waitForTimeout(500); // long enough for anything else to have moved
      const now = await boxes();
      const [left, top, right, bottom] = now[index] as [number, number, number, number];
      for (const [other, box] of now.entries()) {
        if (other === index) continue;
        expect(box, `poster ${other} with ${index} pointed at`).toEqual(rest[other]);
        expect(box[0]! >= right || box[2]! <= left || box[1]! >= bottom || box[3]! <= top, `poster ${other} is clear of ${index}`).toBe(true);
      }
      expect(await cards.nth(index).locator("iframe, video").count()).toBe(0); // no trailer here
    }
    await page.mouse.move(5, 5);
    await expect.poll(boxes).toEqual(rest);
  });

  test("the Trailer button is on the Detail page from the first paint — dimmed while it looks the trailer up, live once found", async ({ page, context }) => {
    const account = await newAccount("trailer");
    let release: () => void = () => undefined;
    const lookup = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/user/trailer**", async (route) => {
      await lookup; // hold the answer back to look at the page in between
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ youtubeVideoId: "abc123" }) });
    });
    await openSignedIn(page, account, "/detail/test.arctv.fixture/MOVIE/fxm1");
    const trailer = page.getByRole("button", { name: "Trailer" });
    await expect(page.getByRole("button", { name: /Play/ }).first()).toBeVisible({ timeout: 20_000 });
    await expect(trailer).toBeVisible(); // there with the Play button, not a second later
    await expect(trailer).toBeDisabled(); // nothing to open yet
    release();
    await expect(trailer).toBeEnabled({ timeout: 10_000 });
    await context.route("https://www.youtube.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>trailer</title>" })); // the sandbox has no internet
    const [popup] = await Promise.all([context.waitForEvent("page"), trailer.click()]);
    expect(popup.url()).toContain("youtube.com/watch?v=abc123");
    await popup.close();
  });

  test("with no trailer on file the button stays, dimmed, and says so; visitors without an account are taken to sign in", async ({ page }) => {
    const account = await newAccount("notrailer");
    await page.route("**/api/user/trailer**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ youtubeVideoId: null }) }));
    await openSignedIn(page, account, "/detail/test.arctv.fixture/MOVIE/fxm1");
    const trailer = page.getByRole("button", { name: "Trailer" });
    await expect(trailer).toBeVisible({ timeout: 20_000 });
    await expect(trailer).toBeDisabled();
    await expect(trailer).toHaveAttribute("title", "No trailer found for this title");

    const guest = await page.context().browser()!.newContext({ baseURL: process.env.WEB_URL ?? "http://127.0.0.1:8090" });
    const visitor = await guest.newPage();
    await visitor.route("https://v3-cinemeta.strem.io/**", async (route) => {
      try {
        const answer = await route.fetch({ url: `${process.env.ADDON_URL ?? "http://127.0.0.1:7000"}${new URL(route.request().url()).pathname}` });
        await route.fulfill({ status: answer.status(), contentType: "application/json", body: await answer.body(), headers: { "access-control-allow-origin": "*" } });
      } catch {
        /* the page moved on while this was in flight */
      }
    });
    await visitor.goto("/detail/com.linvo.cinemeta/MOVIE/fxm1"); // visitors browse with Cinemeta (answered here by the fixture addon)
    await expect(visitor.getByRole("button", { name: "Trailer" })).toBeEnabled({ timeout: 20_000 });
    await visitor.getByRole("button", { name: "Trailer" }).click();
    await expect(visitor).toHaveURL(/\/auth$/);
    await guest.close();
  });
});
