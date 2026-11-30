import { expect, test } from "./fixtures";

test.describe("popup", () => {
  test.beforeEach(async ({ page, ext }) => {
    await page.goto(`chrome-extension://${ext.id}/popup.html`);
    await page.locator("#tab-youtube").click();
  });

  test("lists every toggle for each site", async ({ page }) => {
    // 31 toggles plus the site switch.
    await expect(page.locator("#panel-youtube input.switch")).toHaveCount(32);
    await page.locator("#tab-instagram").click();
    await expect(page.locator("#panel-instagram")).toBeVisible();
    await expect(page.locator("#panel-youtube")).toBeHidden();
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

  test("reflects changes made elsewhere", async ({ page, ext }) => {
    await ext.set({ youtube: ["shorts"] });
    await expect(page.getByLabel("Hide Shorts")).toBeChecked();
  });

  test("reopens on the last tab used", async ({ page }) => {
    await page.locator("#tab-instagram").click();
    await page.reload();
    await expect(page.locator("#tab-instagram")).toHaveAttribute("aria-selected", "true");
    await page.locator("#tab-youtube").click();
  });
});
