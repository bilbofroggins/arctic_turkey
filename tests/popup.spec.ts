import { expect, test } from "./fixtures";

test.describe("popup: blocker", () => {
  test.beforeEach(async ({ page, ext }) => {
    await page.goto(`chrome-extension://${ext.id}/popup.html`);
    await expect(page.locator("#tab-blocker")).toHaveAttribute("aria-selected", "true");
    await page.locator("#open-youtube").click();
  });

  test("lists the sites, and opens each one's toggles", async ({ page }) => {
    await expect(page.locator("#site-list")).toBeHidden();
    // 31 toggles plus the site switch.
    await expect(page.locator("#panel-youtube input.switch")).toHaveCount(32);
    await expect(page.locator("#back-youtube")).toBeFocused();

    await page.locator("#back-youtube").click();
    await expect(page.locator("#site-list")).toBeVisible();
    await expect(page.locator("#panel-youtube")).toBeHidden();
    await expect(page.locator("#site-list > li")).toHaveCount(2);

    await page.locator("#open-instagram").click();
    await expect(page.locator("#panel-instagram")).toBeVisible();
    // 7 toggles plus the site switch.
    await expect(page.locator("#panel-instagram input.switch")).toHaveCount(8);
  });

  test("a toggle saves straight away", async ({ page, ext }) => {
    await page.getByLabel("Hide comments").check();
    await expect.poll(async () => (await ext.get()).youtube.toggles.comments).toBe(true);
    await page.getByLabel("Hide comments").uncheck();
    await expect.poll(async () => (await ext.get()).youtube.toggles.comments).toBe(false);
  });

  test("a parent covers its children and gives their values back", async ({ page, ext }) => {
    const parent = page.getByLabel("Hide video sidebar");
    const playlist = page.getByLabel("Playlist", { exact: true });
    const chat = page.getByLabel("Live chat");

    await playlist.check();
    await parent.check();
    await expect(chat).toBeChecked();
    await expect(chat).toBeDisabled();
    await expect(playlist).toBeDisabled();
    // Covering a child doesn't change what's stored for it.
    const stored = (await ext.get()).youtube.toggles;
    expect(stored.sidebarLiveChat).toBe(false);
    expect(stored.sidebarPlaylist).toBe(true);

    await parent.uncheck();
    await expect(chat).not.toBeChecked();
    await expect(chat).toBeEnabled();
    await expect(playlist).toBeChecked();
  });

  test("the site switch disables the list", async ({ page, ext }) => {
    const master = page.getByLabel("YouTube enabled");
    await expect(master).toBeChecked();
    await master.uncheck();
    await expect(page.getByLabel("Hide comments")).toBeDisabled();
    await expect.poll(async () => (await ext.get()).youtube.enabled).toBe(false);
    await master.check();
    await expect(page.getByLabel("Hide comments")).toBeEnabled();
  });

  test("the site list shows each site's switch and how many toggles are on", async ({
    page,
    ext,
  }) => {
    const summary = page.locator("#summary-youtube");
    const listSwitch = page.locator("#youtube-enabled-list");
    await page.getByLabel("Hide comments").check();
    // A parent counts once, not once per child it covers.
    await page.getByLabel("Hide video sidebar").check();
    await page.locator("#back-youtube").click();
    await expect(summary).toHaveText("2 on");
    await expect(page.locator("#summary-instagram")).toHaveText("0 on");

    await listSwitch.uncheck();
    await expect(summary).toHaveText("Off");
    await expect.poll(async () => (await ext.get()).youtube.enabled).toBe(false);
    await page.locator("#open-youtube").click();
    await expect(page.getByLabel("YouTube enabled")).not.toBeChecked();
    await expect(page.getByLabel("Hide comments")).toBeDisabled();
  });

  test("reflects changes made elsewhere", async ({ page, ext }) => {
    await ext.set({ youtube: ["shorts"] });
    await expect(page.getByLabel("Hide Shorts")).toBeChecked();
  });

  test("reopens on the last site and tab used", async ({ page }) => {
    await page.locator("#back-youtube").click();
    await page.locator("#open-instagram").click();
    await page.reload();
    await expect(page.locator("#panel-instagram")).toBeVisible();
    await expect(page.locator("#site-list")).toBeHidden();

    await page.locator("#back-instagram").click();
    await page.reload();
    await expect(page.locator("#site-list")).toBeVisible();

    await page.locator("#tab-tracker").click();
    await page.reload();
    await expect(page.locator("#tab-tracker")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#panel-tracker")).toBeVisible();
    await expect(page.locator("#panel-blocker")).toBeHidden();
  });

  test("arrow keys move between the tabs", async ({ page }) => {
    await page.locator("#tab-blocker").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#tab-tracker")).toBeFocused();
    await expect(page.locator("#panel-tracker")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#tab-blocker")).toBeFocused();
    await expect(page.locator("#panel-blocker")).toBeVisible();
  });
});
