import { expect, test } from "@playwright/test";
import { newAccount, openSignedIn } from "./helpers";

/** "Picked for you" takes TV shows as well as movies: a show can be rated like a movie, and the rating is stored on the account as a TV show. */
test.describe("Picked for you with TV shows", () => {
  test("rating a TV show from its menu is stored as a TV show, and the Home row can then hold shows", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1920", "one size is enough");
    const account = await newAccount("picked-tv");
    await account.tv.seedWatched({ contentId: "fxm1", title: "Fixture Movie One" });
    await account.tv.seedWatched({ contentId: "fxm2", title: "Fixture Movie Two" });
    await openSignedIn(page, account, "/tv");
    const card = page.locator(".grid .card__surface").first();
    await expect(card).toBeVisible();
    await card.click({ button: "right" });
    const dialog = page.getByRole("dialog", { name: /Actions for/ });
    await expect(dialog.getByRole("button", { name: "Like" })).toBeVisible(); // shows get the rating buttons now
    await dialog.getByRole("button", { name: "Like" }).click();
    await expect.poll(async () => {
      const r = await account.tv.get("/user/feedback?profileId=main");
      return (r.body?.items ?? []).map((i: { contentType: string; feedback: string }) => `${i.contentType}:${i.feedback}`);
    }).toEqual(["TV_SHOW:like"]);

    await page.goto("/");
    const row = page.locator("section", { has: page.getByRole("heading", { name: "Picked for you" }) });
    await expect(row).toBeVisible({ timeout: 20_000 });
    const hrefs = await row.locator("a[href*='/detail/']").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.some((h) => h!.includes("/TV_SHOW/")), hrefs.join("\n")).toBe(true);
  });

  test("what is most like the titles you like comes first, also when it is on no Home row, and says which one it is like", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1920", "one size is enough");
    const account = await newAccount("picked-like");
    // Plus and the ratings are answered here, so that it does not depend on the backend's version
    await page.route("**/api/user/plus", (route) => route.fulfill({ json: { active: true, plan: "early_access", validUntil: null, cancelAtPeriodEnd: false, paywall: false, prices: null } }));
    const liked = [["tt9000001", "Liked One"], ["tt9000002", "Liked Two"], ["tt9000003", "Liked Three"]].map(([contentId, title]) => ({ profileId: "main", providerId: "test.arctv.fixture", contentId, contentType: "MOVIE", title, feedback: "like", updatedAt: new Date().toISOString() }));
    await page.route(/\/api\/user\/feedback/, (route) => route.fulfill({ json: { items: liked } }));
    const asked: string[] = [];
    await page.route(/\/api\/similar/, (route) => {
      const id = new URL(route.request().url()).searchParams.get("imdbId")!;
      asked.push(id);
      const near = (n: number, year = 2015) => ({ imdbId: `tt91000${id.slice(-1)}${n}`, type: "MOVIE", title: `Alike ${id.slice(-1)}-${n}`, year, rating: 8, overview: "", poster: null, backdrop: null, genres: ["Drama"] });
      return route.fulfill({ json: { available: true, items: [near(1), near(2), near(3, new Date().getFullYear() + 1)] } });
    });
    await openSignedIn(page, account, "/");
    const row = page.locator("section", { has: page.getByRole("heading", { name: "Picked for you" }) });
    await expect(row).toBeVisible({ timeout: 20_000 });
    const link = (n: string) => row.locator(`a[href*="/MOVIE/tt91000${n}"]`).first();
    for (const n of ["11", "12", "21", "22", "31", "32"]) await expect(link(n)).toBeAttached();
    await expect(link("13")).toHaveCount(0); // not out yet
    await link("11").hover();
    await expect(row.getByText("Because you liked Liked One").first()).toBeVisible();
    const first = await row.locator("a[href*='/detail/']").first().getAttribute("href");
    expect(first).toContain("tt91000");
    expect([...asked].sort()).toEqual(["tt9000001", "tt9000002", "tt9000003"]); // once each

    await page.reload();
    await expect(link("11")).toBeAttached({ timeout: 20_000 });
    expect(asked).toHaveLength(3); // kept in the browser
  });
});
