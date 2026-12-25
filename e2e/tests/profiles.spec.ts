import { expect, test, type Page } from "@playwright/test";
import { newAccount, openSignedIn, shot } from "./helpers";

const profile = (id: string, name: string, avatar: string, kind: "adult" | "kids", hasPin: boolean) => ({ id, name, avatar, kind, hasPin, isDefault: id === "main" });

/** Three profiles, whatever the backend under test knows about profiles; selecting one checks the PIN 1234. */
async function withProfiles(page: Page) {
  const list = [profile("main", "Mike", "owl", "adult", false), profile("b", "Sara", "fox", "adult", true), profile("c", "Leo", "dragon", "kids", false)];
  await page.route("**/api/profiles", (route) => (route.request().method() === "GET" ? route.fulfill({ json: { supported: true, plus: true, limit: 5, profiles: list, active: "main" } }) : route.continue()));
}

test.describe("Who's watching?", () => {
  test("the modern layout shows a card per profile, and the page takes the colour of the one pointed at", async ({ page }) => {
    await openSignedIn(page, await newAccount("profcards"), "/");
    await withProfiles(page);
    await page.goto("/profiles");
    await expect(page.getByRole("heading", { name: "Who's watching?", level: 1 })).toBeVisible();
    await expect(page.locator(".profilecard")).toHaveCount(4); // with Add profile
    await expect(page.locator(".profiletile")).toHaveCount(0);
    const tone = () => page.locator(".profiles").evaluate((el) => getComputedStyle(el).getPropertyValue("--tone"));
    expect(await tone()).toBe("#5118a4"); // the profile in use
    const sara = page.getByRole("button", { name: "Sara, locked with a PIN" });
    const before = (await page.getByRole("button", { name: "Leo, kids profile" }).boundingBox())!;
    await sara.hover();
    await expect.poll(tone).toBe("#055cdc");
    await page.waitForTimeout(400);
    expect((await page.getByRole("button", { name: "Leo, kids profile" }).boundingBox())!).toEqual(before); // nothing is pushed aside
    await shot(page, "profiles");

    await sara.click();
    const pin = page.getByRole("dialog", { name: "Enter the PIN for Sara" });
    await expect(pin.getByLabel("PIN for Sara")).toBeFocused();
    await page.keyboard.type("12");
    await expect(pin.locator('[data-filled="true"]')).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(pin).toHaveCount(0);
  });

  test("managing: the edit window previews the card as it is changed", async ({ page }) => {
    await openSignedIn(page, await newAccount("profedit"), "/");
    await withProfiles(page);
    await page.goto("/profiles");
    await page.getByRole("button", { name: "Manage profiles" }).click();
    await page.getByRole("button", { name: "Edit Leo, kids profile" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Leo" });
    await dialog.getByLabel("Name").fill("Leonard");
    await dialog.getByRole("radio", { name: "Frog" }).click();
    const card = dialog.locator(".profilecard");
    await expect(card).toContainText("Leonard");
    await expect(card.getByRole("img", { name: "Frog picture" })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("heading", { name: "Who's watching?" })).toBeVisible();
  });

  test("the original layout keeps its small tiles", async ({ page }) => {
    await openSignedIn(page, await newAccount("proforig"), "/");
    await withProfiles(page);
    await page.evaluate(() => localStorage.setItem("mtv:v1:layout", JSON.stringify("original")));
    await page.goto("/profiles");
    await expect(page.getByText("Who's watching today?")).toBeVisible();
    await expect(page.locator(".profiletile")).toHaveCount(4);
    await expect(page.locator(".profilecard")).toHaveCount(0);
  });
});
