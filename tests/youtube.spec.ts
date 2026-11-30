import type { Page } from "@playwright/test";
import { expect, expectApplied, expectToggleHides, test, waitForVideo } from "./fixtures";

// Fixed test pages. If one stops working (video deleted, stream ended), swap
// in any page with the same features.
const VIDEO = "https://www.youtube.com/watch?v=WbM7GP7QoEM";
const VIDEO_WITH_END_CARDS = "https://www.youtube.com/watch?v=9KN4XaNE0ec";
const PLAYLIST =
  "https://www.youtube.com/watch?v=AaZ_RSt0KP8&list=PLkahZjV5wKe8w9GC_n2yyhx6Wj-NKzzeE";
const LIVE = "https://www.youtube.com/@LofiGirl/live";
const SEARCH = "https://www.youtube.com/results?search_query=lofi+hip+hop";
// A music stream: its sidebar reliably recommends a mix.
const MUSIC = "https://www.youtube.com/watch?v=jfKfPfyJRdk";
const HOME = "https://www.youtube.com/";
// Searching for games puts a "YouTube Playables" row in the results.
const PLAYABLES_SEARCH = "https://www.youtube.com/results?search_query=youtube+playables+games";
const PLAYABLES_PAGE = "https://www.youtube.com/playables";

async function go(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
}

/** Opens the full left guide. YouTube remembers whether the user collapsed
 * it, so it can start collapsed to the narrow icon strip. */
async function openGuide(page: Page): Promise<void> {
  const guide = page.locator("tp-yt-app-drawer#guide");
  const fullGuide = page.locator("tp-yt-app-drawer#guide[opened] ytd-guide-renderer");
  const miniGuide = page.locator("ytd-mini-guide-renderer");
  // Wait until the page has settled on one or the other before deciding.
  await expect(fullGuide.or(miniGuide).first()).toBeVisible();
  if (await fullGuide.isVisible()) return;
  await page.locator("#guide-button").first().click();
  await expect(guide).toHaveAttribute("opened", "");
}

/** CSS toggles: [toggle ids, page, element that should disappear]. */
const CSS_CASES: [string, string[], string, string][] = [
  ["home feed", ["homeFeed"], "https://www.youtube.com/", 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer'],
  ["sidebar", ["sidebar"], VIDEO, "ytd-watch-flexy #secondary"],
  ["sidebar: recommended", ["sidebarRecommended"], VIDEO, "ytd-watch-flexy #related"],
  ["sidebar: playlist", ["sidebarPlaylist"], PLAYLIST, "ytd-watch-flexy #secondary ytd-playlist-panel-renderer"],
  ["sidebar: live chat", ["sidebarLiveChat"], LIVE, "ytd-watch-flexy ytd-live-chat-frame"],
  ["shorts: home shelf", ["shorts"], "https://www.youtube.com/", "ytd-rich-shelf-renderer[is-shorts]"],
  ["shorts: search shelf", ["shorts"], SEARCH, 'grid-shelf-view-model:has(a[href^="/shorts/"])'],
  ["shorts: nav entry", ["shorts"], "https://www.youtube.com/", 'ytd-guide-entry-renderer:has(a#endpoint[title="Shorts"])'],
  ["playables: search row", ["playables"], PLAYABLES_SEARCH, "ytd-horizontal-card-list-renderer:has(ytd-mini-game-card-view-model)"],
  ["playables: games page", ["playables"], PLAYABLES_PAGE, "ytd-rich-item-renderer:has(ytd-mini-game-card-view-model)"],
  ["mixes: search", ["mixes"], SEARCH, 'yt-lockup-view-model:has(a[href*="start_radio=1"])'],
  ["mixes: sidebar", ["mixes"], MUSIC, 'ytd-watch-flexy #related yt-lockup-view-model:has(a[href*="start_radio=1"])'],
  ["comments", ["comments"], VIDEO, "ytd-watch-flexy ytd-comments#comments"],
  ["video info", ["videoInfo"], VIDEO, "ytd-watch-flexy ytd-watch-metadata"],
  ["video info: buttons", ["videoInfoActions"], VIDEO, "ytd-watch-metadata #actions"],
  ["video info: description", ["videoInfoDescription"], VIDEO, "ytd-watch-metadata #description"],
  ["top bar", ["topBar"], "https://www.youtube.com/", "#masthead-container"],
  ["notifications", ["notifications"], "https://www.youtube.com/", "ytd-notification-topbar-button-renderer"],
  ["left nav", ["leftNav"], "https://www.youtube.com/", "tp-yt-app-drawer#guide"],
  ["nav: home", ["navHome"], "https://www.youtube.com/", 'ytd-guide-entry-renderer:has(> a[href="/"])'],
  ["nav: subscriptions", ["navSubscriptions"], "https://www.youtube.com/", 'ytd-guide-section-renderer:has(a[href="/feed/subscriptions"])'],
  ["nav: you", ["navYou"], "https://www.youtube.com/", 'ytd-guide-section-renderer:has(a[href="/feed/history"])'],
  ["nav: explore", ["navExplore"], "https://www.youtube.com/", 'ytd-guide-section-renderer:has(a[href="/feed/storefront"])'],
  ["nav: more from YouTube", ["navMore"], "https://www.youtube.com/", 'ytd-guide-section-renderer:has(a[href="/premium"])'],
  ["nav: settings", ["navSettings"], "https://www.youtube.com/", 'ytd-guide-section-renderer:has(a[href="/reporthistory"])'],
  ["nav: footer", ["navFooter"], "https://www.youtube.com/", "ytd-guide-renderer #footer"],
];

test.describe("youtube css toggles", () => {
  for (const [name, ids, url, selector] of CSS_CASES) {
    test(name, async ({ page, ext }) => {
      await go(page, url);
      if (/guide|tp-yt-app-drawer/.test(selector)) await openGuide(page);
      const target = page.locator(selector);
      if (selector.includes("ytd-comments")) {
        await page.mouse.wheel(0, 800);
      }
      await expectToggleHides(page, ext, "youtube", ids, target);
    });
  }
});

test.describe("youtube parent toggles", () => {
  test("a parent hides its children's targets and keeps their own values", async ({ page, ext }) => {
    await go(page, VIDEO);
    await ext.set({ youtube: ["sidebar", "comments"] });
    await expectApplied(page, ["comments", "sidebar", "sidebarLiveChat", "sidebarPlaylist", "sidebarRecommended"]);
    await expect(page.locator("ytd-watch-flexy #related")).toBeHidden();
  });

  test("site switch off removes everything", async ({ page, ext }) => {
    await go(page, "https://www.youtube.com/");
    await ext.set({ youtube: ["homeFeed", "topBar"] }, ["youtube"]);
    await expectApplied(page, []);
    await expect(page.locator("#masthead-container")).toBeVisible();
  });

  test("settings survive navigating within YouTube", async ({ page, ext }) => {
    await go(page, "https://www.youtube.com/");
    await ext.set({ youtube: ["comments", "homeFeed"] });
    await expectApplied(page, ["comments", "homeFeed"]);
    await openGuide(page);
    // Click through to a video so YouTube navigates without a reload.
    await page.locator("ytd-guide-entry-renderer a[href='/feed/subscriptions']").first().click();
    await page.waitForURL(/feed\/subscriptions/);
    await page.locator("ytd-browse a[href^='/watch?v=']").first().click();
    await page.waitForURL(/watch\?v=/);
    await expectApplied(page, ["comments", "homeFeed"]);
    await page.mouse.wheel(0, 800);
    await expect(page.locator("ytd-watch-flexy ytd-comments#comments")).toBeHidden();
  });
});

test.describe("youtube ads and promotions", () => {
  // Paid ads aren't served on every load, so each page is tried and the test
  // only checks the ones that showed an ad.
  const AD_PAGES: [string, string][] = [
    [HOME, "#masthead-ad ytd-ad-slot-renderer, ytd-rich-item-renderer:has(ytd-ad-slot-renderer)"],
    [SEARCH, "ytd-ad-slot-renderer"],
    [VIDEO, "ytd-watch-flexy #secondary ytd-ad-slot-renderer"],
  ];

  test("sponsored ads are hidden where they appear", async ({ page, ext }) => {
    let checked = 0;
    for (const [url, selector] of AD_PAGES) {
      await ext.set({ youtube: [] });
      await go(page, url);
      const ad = page.locator(selector);
      const appeared = await ad
        .first()
        .waitFor({ state: "visible", timeout: 15_000 })
        .then(() => true)
        .catch(() => false);
      if (!appeared) continue;
      checked++;
      await ext.set({ youtube: ["sponsored"] });
      await expect(ad.first()).toBeHidden();
      // Hiding an ad card in the home grid must not leave an empty slot.
      const emptySlots = await page
        .locator("ytd-rich-item-renderer:has(ytd-ad-slot-renderer)")
        .evaluateAll((els) => els.filter((e) => e.checkVisibility()).length);
      expect(emptySlots).toBe(0);
    }
    test.skip(checked === 0, "YouTube didn't show any page ads this run");
  });

  /** Adds a fake section to the home grid, the way YouTube adds a promotion
   * between rows. Used because the test account isn't shown real offers. */
  async function injectSection(page: Page, childTag: string, text: string): Promise<void> {
    await page.evaluate(
      ([tag, label]) => {
        const contents = document.querySelector('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents');
        const section = document.createElement("ytd-rich-section-renderer");
        section.id = "ct-test-promo";
        section.style.cssText = "display:block;height:200px";
        contents?.prepend(section);
        // YouTube's element replaces its children with its own template when it
        // starts up, so the content goes into that template's #content, the
        // same place YouTube puts it.
        const child = document.createElement(tag);
        child.textContent = label;
        (section.querySelector("#content") ?? section).append(child);
      },
      [childTag, text],
    );
  }

  test("YouTube promotions are hidden (simulated offer)", async ({ page, ext }) => {
    await go(page, HOME);
    await page.locator('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents').waitFor();
    const promo = page.locator("#ct-test-promo");

    // A section built from YouTube's promotion banner element.
    await injectSection(page, "ytd-statement-banner-renderer", "Get streaming services");
    await expect(promo).toBeVisible();
    await ext.set({ youtube: ["promotions"] });
    await expect(promo).toBeHidden();

    // A section that is only recognisable by its "YouTube featured" label.
    await ext.set({ youtube: [] });
    await page.evaluate(() => document.querySelector("#ct-test-promo")?.remove());
    await injectSection(page, "div", "YouTube featured · Save up to 85%");
    await expect(promo).toBeVisible();
    await ext.set({ youtube: ["promotions"] });
    await expect(promo).toBeHidden();
    await ext.set({ youtube: [] });
    await expect(promo).toBeVisible();
  });

  test("the ads parent covers promotions and sponsored ads", async ({ page, ext }) => {
    await go(page, HOME);
    await ext.set({ youtube: ["ads"] });
    await expectApplied(page, ["ads", "promotions", "sponsored"]);
  });
});

test.describe("youtube home feed scroll limit", () => {
  const ITEMS = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer';
  const itemCount = (page: Page) => page.locator(ITEMS).count();

  async function scrollDown(page: Page, times = 5): Promise<void> {
    for (let i = 0; i < times; i++) {
      await page.mouse.wheel(0, 5000);
      await page.waitForTimeout(800);
    }
  }

  test("the feed stops after the first batch and Load more adds one batch", async ({ page, ext }) => {
    await ext.set({ youtube: ["limitScroll"] });
    await go(page, HOME);
    await page.locator(ITEMS).first().waitFor();
    await page.waitForTimeout(1500);
    const firstBatch = await itemCount(page);

    await scrollDown(page);
    expect(await itemCount(page), "scrolling shouldn't load more").toBe(firstBatch);

    const button = page.locator("#ct-load-more");
    await expect(button).toBeVisible();
    await button.click();
    await expect.poll(() => itemCount(page)).toBeGreaterThan(firstBatch);
    const secondBatch = await itemCount(page);
    await expect(button).toBeVisible();

    await scrollDown(page);
    expect(await itemCount(page), "one click loads one batch").toBe(secondBatch);
  });

  test("turning the limit off brings infinite scrolling back", async ({ page, ext }) => {
    await ext.set({ youtube: ["limitScroll"] });
    await go(page, HOME);
    await page.locator(ITEMS).first().waitFor();
    await page.waitForTimeout(1500);
    const firstBatch = await itemCount(page);

    await ext.set({ youtube: [] });
    await expect(page.locator("#ct-load-more")).toBeHidden();
    await scrollDown(page);
    await expect.poll(() => itemCount(page)).toBeGreaterThan(firstBatch);
  });
});

test.describe("youtube end screen", () => {
  /** Seeks to a few seconds before the end and lets the video run out. */
  async function playToEnd(page: Page, before: number): Promise<void> {
    await waitForVideo(page);
    await page.evaluate((s) => {
      const p = document.querySelector("#movie_player") as HTMLElement & {
        getDuration(): number;
        seekTo(t: number, allowSeekAhead: boolean): void;
        playVideo(): void;
      };
      p.seekTo(p.getDuration() - s, true);
      p.playVideo();
    }, before);
  }

  test("end screen cards", async ({ page, ext }) => {
    await ext.set({ youtube: [] });
    await go(page, VIDEO_WITH_END_CARDS);
    await playToEnd(page, 12);
    const cards = page.locator("#movie_player .ytp-ce-element");
    await expect(cards.first()).toBeVisible();
    await ext.set({ youtube: ["endScreenCards"] });
    await expect(cards.first()).toBeHidden();
    await ext.set({ youtube: [] });
    await expect(cards.first()).toBeVisible();
  });

  test("end screen feed", async ({ page, ext }) => {
    await ext.set({ youtube: ["autoplay"] }); // so the video stops at the end
    await go(page, VIDEO);
    await playToEnd(page, 3);
    const wall = page.locator(
      "#movie_player .ytp-fullscreen-grid-stills-container, #movie_player .html5-endscreen",
    );
    await expect
      .poll(() => wall.evaluateAll((els) => els.filter((e) => e.checkVisibility()).length), {
        timeout: 20_000,
      })
      .toBeGreaterThan(0);
    await ext.set({ youtube: ["autoplay", "endScreenFeed"] });
    await expect
      .poll(() => wall.evaluateAll((els) => els.filter((e) => e.checkVisibility()).length))
      .toBe(0);
  });
});

test.describe("youtube player settings", () => {
  async function autoplayState(page: Page): Promise<string | null> {
    return page
      .locator("#movie_player .ytp-autonav-toggle-button")
      .first()
      .getAttribute("aria-checked");
  }

  test("disable autoplay", async ({ page, ext }) => {
    await ext.set({ youtube: [] });
    await go(page, VIDEO);
    await waitForVideo(page);
    // Make sure autoplay starts on, so the test shows the extension turning it off.
    if ((await autoplayState(page)) !== "true") {
      await page.locator("#movie_player button.ytp-autonav-toggle").first().click({ force: true });
    }
    await expect.poll(() => autoplayState(page)).toBe("true");
    await ext.set({ youtube: ["autoplay"] });
    await expect.poll(() => autoplayState(page)).toBe("false");
  });

  test("disable annotations", async ({ page, ext }) => {
    await ext.set({ youtube: [] });
    await go(page, VIDEO);
    await waitForVideo(page);
    const item = page
      .locator('#movie_player .ytp-settings-menu [role="menuitemcheckbox"]')
      .filter({ hasText: "Annotations" });
    const state = () => item.first().getAttribute("aria-checked");

    // Open the settings menu once so the switch exists, and turn it on.
    await page.locator("#movie_player").hover();
    await page.locator("#movie_player .ytp-settings-button").click();
    await item.first().waitFor({ state: "attached" });
    if ((await state()) !== "true") await item.first().click();
    await expect.poll(state).toBe("true");
    await page.keyboard.press("Escape");

    await ext.set({ youtube: ["annotations"] });
    await expect.poll(state).toBe("false");
  });

  test("annotations switch is turned off on a fresh page", async ({ page, ext }) => {
    // The switch doesn't exist until the menu is opened, so this checks that
    // the content script opens it itself.
    await ext.set({ youtube: ["annotations"] });
    await go(page, VIDEO);
    await waitForVideo(page);
    const item = page
      .locator('#movie_player .ytp-settings-menu [role="menuitemcheckbox"]')
      .filter({ hasText: "Annotations" });
    await item.first().waitFor({ state: "attached" });
    await expect.poll(() => item.first().getAttribute("aria-checked")).toBe("false");
    // The menu must not be left open.
    await expect(page.locator("#movie_player .ytp-settings-menu")).toBeHidden();
  });
});

test.describe("youtube greyscale", () => {
  /** Every loaded image and video at least 120px wide, except avatars and
   * banners, that has no greyscale filter on itself or an ancestor. Also
   * returns how many were checked. */
  async function inColour(page: Page): Promise<{ checked: number; colour: string[] }> {
    return page.evaluate(() => {
      const grey = (el: Element | null): boolean => {
        for (let n = el; n; n = n.parentElement) {
          if (getComputedStyle(n).filter.includes("grayscale(1)")) return true;
        }
        return false;
      };
      const skip = "yt-avatar-shape, #avatar, yt-image-banner-view-model, ytd-topbar-logo-renderer";
      let checked = 0;
      const colour: string[] = [];
      for (const el of document.querySelectorAll<HTMLImageElement | HTMLVideoElement>("img, video")) {
        const loaded = el instanceof HTMLImageElement ? el.complete && el.naturalWidth > 0 : el.readyState > 0;
        if (!loaded || el.getBoundingClientRect().width < 120 || !el.checkVisibility()) continue;
        if (el.closest(skip)) continue;
        checked++;
        if (!grey(el)) {
          let owner = el.parentElement;
          while (owner && !owner.tagName.includes("-")) owner = owner.parentElement;
          colour.push(`${el.tagName.toLowerCase()} in ${owner?.tagName.toLowerCase()}`);
        }
      }
      return { checked, colour: [...new Set(colour)] };
    });
  }

  /** The share of an element's pixels that have visible colour. */
  async function colourShare(page: Page, selector: string): Promise<number> {
    const png = (await page.locator(selector).first().screenshot()).toString("base64");
    return page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height);
      let coloured = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (Math.max(r, g, b) - Math.min(r, g, b) > 12) coloured++;
      }
      return coloured / (data.length / 4);
    }, png);
  }

  for (const [name, url] of [
    ["home", "https://www.youtube.com/"],
    ["search", SEARCH],
    ["watch page", VIDEO],
    ["playlist", PLAYLIST],
    ["channel videos", "https://www.youtube.com/@veritasium/videos"],
  ] as const) {
    test(`every video and thumbnail goes grey: ${name}`, async ({ page, ext }) => {
      await go(page, url);
      await page.locator("yt-thumbnail-view-model img, ytd-thumbnail img").first().waitFor();
      await page.waitForTimeout(1500);
      const before = await inColour(page);
      expect(before.checked).toBeGreaterThan(0);
      expect(before.colour.length).toBeGreaterThan(0);

      await ext.set({ youtube: ["greyscale"] });
      await expect.poll(() => inColour(page).then((r) => r.colour)).toEqual([]);

      await ext.set({ youtube: [] });
      await expect.poll(() => inColour(page).then((r) => r.colour.length)).toBeGreaterThan(0);
    });
  }

  test("the playing video and thumbnails are grey on screen", async ({ page, ext }) => {
    await ext.set({ youtube: ["greyscale"] });
    await go(page, VIDEO);
    await waitForVideo(page);
    // Thumbnails load lazily; the sidebar's first few are on screen.
    await page.locator("#related yt-thumbnail-view-model img").first().waitFor();
    await page.waitForTimeout(1500);
    expect(await colourShare(page, "#movie_player video")).toBe(0);
    expect(await colourShare(page, "#related yt-thumbnail-view-model")).toBe(0);
    // Sanity check that the measurement can see colour at all.
    await ext.set({ youtube: [] });
    await expect.poll(() => colourShare(page, "#related yt-thumbnail-view-model")).toBeGreaterThan(0.05);
  });
});
