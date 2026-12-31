import type { Page } from "@playwright/test";
import { expect, expectApplied, expectToggleHides, test } from "./fixtures";

const HOME = "https://www.instagram.com/";
const FOLLOWING_FEED = "https://www.instagram.com/?variant=following";
// The Following feed's title, whose Back link leads to For you.
const FOLLOWING_TITLE = 'main a[href="/?variant=home"]';
const APP_ID = "936619743392459";

async function openHome(page: Page): Promise<void> {
  await page.goto(HOME, { waitUntil: "domcontentloaded" });
  // "attached", not visible: with feed toggles on, the first post may be hidden.
  await page.locator("main article").first().waitFor({ state: "attached" });
  await dismissPopups(page);
}

/** Closes the "Turn on notifications" dialog if Instagram shows it. */
async function dismissPopups(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: "Not Now" })
    .click({ timeout: 3000 })
    .catch(() => {});
}

/** Scrolls the feed until the locator matches, or gives up. */
async function scrollUntil(page: Page, selector: string, maxScrolls = 15): Promise<boolean> {
  for (let i = 0; i < maxScrolls; i++) {
    if ((await page.locator(selector).count()) > 0) return true;
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(800);
  }
  return (await page.locator(selector).count()) > 0;
}

/** Your Following list, straight from Instagram: the answer key. */
async function followingList(page: Page): Promise<string[]> {
  return page.evaluate(async (appId) => {
    const uid = document.cookie.match(/(?:^|;\s*)ds_user_id=(\d+)/)?.[1];
    const names: string[] = [];
    let maxId = "";
    for (let i = 0; i < 50; i++) {
      const res = await fetch(
        `/api/v1/friendships/${uid}/following/?count=200${maxId ? `&max_id=${maxId}` : ""}`,
        { headers: { "X-IG-App-ID": appId } },
      );
      const body = await res.json();
      names.push(...body.users.map((u: { username: string }) => u.username));
      if (!body.next_max_id) break;
      maxId = body.next_max_id;
    }
    return names;
  }, APP_ID);
}

/** The accounts in each post's header: the profile links before the post's
 * permalink. */
async function postAccounts(page: Page): Promise<string[][]> {
  await page.locator("main article").first().waitFor({ state: "attached" });
  return page.locator("main article").evaluateAll((articles) =>
    articles.map((a) => {
      const accounts: string[] = [];
      for (const link of a.querySelectorAll("a[href]")) {
        const href = link.getAttribute("href") ?? "";
        if (/^\/(p|reel)\//.test(href)) break;
        const m = /^\/([A-Za-z0-9._]+)\/$/.exec(href);
        if (m) accounts.push(m[1]);
      }
      return accounts;
    }),
  );
}

interface TrayStory {
  /** The reel's id, which is its owner's user id. */
  id: string;
  username: string;
  unseen: boolean;
  muted: boolean;
}

/** The stories tray as Instagram's own endpoint reports it. */
async function storyTray(page: Page): Promise<TrayStory[]> {
  return page.evaluate(async (appId) => {
    const res = await fetch("/api/v1/feed/reels_tray/", { headers: { "X-IG-App-ID": appId } });
    const body = await res.json();
    return body.tray
      .filter((t: { user?: { username?: string } }) => t.user?.username)
      .map(
        (t: {
          id: number | string;
          user: { username: string };
          seen?: number;
          latest_reel_media?: number;
          muted?: boolean;
        }) => ({
          id: String(t.id),
          username: t.user.username,
          unseen: (t.latest_reel_media ?? 0) > (t.seen ?? 0),
          muted: t.muted === true,
        }),
      );
  }, APP_ID);
}

/** The stories in the row, in the order shown. */
async function rowStories(page: Page, tray: TrayStory[]): Promise<TrayStory[]> {
  const links = page.locator("#ct-stories a");
  await expect(links).toHaveCount(tray.length);
  const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  return hrefs.flatMap((href) => tray.filter((t) => href === `/stories/${t.username}/`));
}

/** Who Instagram's own tray would queue in the viewer for a click on story:
 * a muted account plays on its own. Otherwise an unseen story plays with
 * every unseen one, and a seen story with all of them. Muted accounts are
 * left out. */
function expectedQueue(row: TrayStory[], story: TrayStory): string[] {
  if (story.muted) return [story.username];
  return row.filter((s) => !s.muted && (s.unseen || !story.unseen)).map((s) => s.username);
}

/** Resolves with the next story-viewer query. The gallery viewer, the one
 * Instagram's tray opens, asks for the whole list of reels it goes through.
 * The plain viewer asks for one reel. */
function nextViewerQuery(page: Page): Promise<{ mode: string; reelIds: string[] }> {
  return page
    .waitForRequest((req) =>
      /fb_api_req_friendly_name=PolarisStoriesV3ReelPage(Gallery|Standalone)Query/.test(
        req.postData() ?? "",
      ),
    )
    .then((req) => {
      const form = new URLSearchParams(req.postData() ?? "");
      const vars = JSON.parse(form.get("variables") ?? "{}");
      const gallery = form.get("fb_api_req_friendly_name")?.includes("Gallery");
      return {
        mode: gallery ? "gallery" : "standalone",
        reelIds: (gallery ? vars.reel_ids : vars.reel_ids_arr) ?? [],
      };
    });
}

/** Counts full page loads from now on, to tell in-app navigation from a
 * reload. */
function countPageLoads(page: Page): () => number {
  let loads = 0;
  page.on("request", (req) => {
    if (req.resourceType() === "document" && req.frame() === page.mainFrame()) loads++;
  });
  return () => loads;
}

/** Lets through only requests that read: GETs, route lookups and GraphQL
 * queries. Every write is dropped, including the one that marks a story
 * seen. It's an allowlist, so a renamed write is still dropped. */
async function blockWrites(page: Page): Promise<void> {
  await page.route(/^https:\/\/([^/]+\.)?(instagram|facebook)\.com\//, (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.continue();
    const path = new URL(req.url()).pathname;
    const name = /fb_api_req_friendly_name=([^&]+)/.exec(req.postData() ?? "")?.[1] ?? "";
    const read =
      /^\/ajax\/(route-definition|bulk-route-definitions|navigation)\/$/.test(path) ||
      (path.includes("graphql") && /Query$/.test(name));
    return read ? route.continue() : route.abort();
  });
}

test.describe("instagram home feed", () => {
  test("hide home feed", async ({ page, ext }) => {
    await openHome(page);
    await expectToggleHides(page, ext, "instagram", ["homeFeed"], page.locator("main article"));
  });

  test("hide home feed leaves no loading spinner", async ({ page, ext }) => {
    await ext.set({ instagram: ["homeFeed"] });
    await openHome(page);
    // With every post hidden the feed can't scroll, so a spinner would spin
    // forever. Stories stay.
    await page.waitForTimeout(3000);
    const spinners = await page
      .locator('main [role="progressbar"]')
      .evaluateAll((els) => els.filter((e) => e.checkVisibility()).length);
    expect(spinners).toBe(0);
    await expect(page.locator("main article").first()).toBeHidden();
  });

  test("sponsored posts", async ({ page, ext }) => {
    await openHome(page);
    test.skip(!(await scrollUntil(page, "article[data-ct-sponsored]")), "no ads in the feed right now");
    await expectToggleHides(
      page,
      ext,
      "instagram",
      ["sponsoredPosts"],
      page.locator("article[data-ct-sponsored]"),
    );
  });

  test("suggestion blocks in the feed", async ({ page, ext }) => {
    await openHome(page);
    test.skip(
      !(await scrollUntil(page, "[data-ct-feed-suggestion]")),
      "no suggestion carousel in the feed right now",
    );
    await expectToggleHides(
      page,
      ext,
      "instagram",
      ["feedSuggestions"],
      page.locator("[data-ct-feed-suggestion]"),
    );
  });

  test("the feed parent covers its children", async ({ page, ext }) => {
    await openHome(page);
    await ext.set({ instagram: ["homeFeed"] });
    await expectApplied(page, ["feedSuggestions", "homeFeed", "sponsoredPosts", "suggestedPosts"]);
  });
});

test.describe("instagram following feed", () => {
  test("with the toggle off, home stays on For you", async ({ page, ext }) => {
    await ext.set({ instagram: ["sponsoredPosts", "feedSuggestions"] });
    await openHome(page);
    await page.waitForTimeout(2000);
    expect(page.url()).toBe(HOME);
    await expect(page.locator("#ct-stories")).toHaveCount(0);
  });

  test("home opens the Following feed, with only accounts you follow", async ({ page, ext }) => {
    await ext.set({ instagram: ["suggestedPosts"] });
    await openHome(page);
    await expect(page).toHaveURL(FOLLOWING_FEED);
    await expect(page.locator(FOLLOWING_TITLE)).toBeAttached();

    const following = await followingList(page);
    expect(following.length).toBeGreaterThan(0);
    const posts = await postAccounts(page);
    expect(posts.length).toBeGreaterThan(0);
    const strangers = posts.filter((accounts) => !accounts.some((n) => following.includes(n)));
    expect(strangers).toEqual([]);
  });

  test("turning it on in the For you feed switches feeds without a reload", async ({
    page,
    ext,
  }) => {
    await openHome(page);
    const loads = countPageLoads(page);
    await ext.set({ instagram: ["suggestedPosts"] });
    await expect(page).toHaveURL(FOLLOWING_FEED);
    await expect(page.locator(FOLLOWING_TITLE)).toBeAttached();
    expect(loads()).toBe(0);
  });

  test("the Home link opens the Following feed without a reload", async ({ page, ext }) => {
    await ext.set({ instagram: ["suggestedPosts"] });
    await page.goto("https://www.instagram.com/explore/", { waitUntil: "domcontentloaded" });
    await dismissPopups(page);
    const loads = countPageLoads(page);
    await page.locator('a[href="/"]:has(svg[aria-label="Home"])').first().click();
    await expect(page).toHaveURL(FOLLOWING_FEED);
    await expect(page.locator(FOLLOWING_TITLE)).toBeAttached();
    expect(loads()).toBe(0);
  });

  test("the stories row lists everyone with a story", async ({ page, ext }) => {
    await ext.set({ instagram: ["suggestedPosts"] });
    await page.goto(FOLLOWING_FEED, { waitUntil: "domcontentloaded" });
    const tray = await storyTray(page);
    test.skip(tray.length === 0, "nobody you follow has a story right now");
    const links = page.locator("#ct-stories a");
    await expect(links).toHaveCount(tray.length);
    // Instagram reorders the tray between requests, so compare sorted.
    const shown = await links.evaluateAll((as) =>
      as.map((a) => `${a.getAttribute("href")} unseen=${a.hasAttribute("data-unseen")}`),
    );
    expect(shown.sort()).toEqual(
      tray.map((t) => `/stories/${t.username}/ unseen=${t.unseen}`).sort(),
    );
    await expect(links.first().locator("img")).toHaveJSProperty("complete", true);

    await ext.set({ instagram: [] });
    await expect(page.locator("#ct-stories")).toHaveCount(0);
  });

  test("a story opens in Instagram's viewer and closes back to the feed", async ({
    page,
    ext,
  }) => {
    // Opening a story would tell its owner you watched it. Drop every request
    // that writes, which includes the one that marks a story seen.
    await blockWrites(page);
    await ext.set({ instagram: ["suggestedPosts"] });
    await page.goto(FOLLOWING_FEED, { waitUntil: "domcontentloaded" });
    const tray = await storyTray(page);
    test.skip(tray.length === 0, "nobody you follow has a story right now");
    await dismissPopups(page);
    const story = page.locator("#ct-stories a").last();
    const href = await story.getAttribute("href");
    const loads = countPageLoads(page);

    await story.click();
    await expect(page).toHaveURL(`https://www.instagram.com${href}`);
    const close = page.getByRole("button", { name: "Close" }).first();
    await expect(close).toBeVisible();
    expect(loads()).toBe(0);

    await close.click();
    await expect(page).toHaveURL(FOLLOWING_FEED);
    await expect(page.locator("#ct-stories a").first()).toBeVisible();
    expect(loads()).toBe(0);
  });

  test("a story opens with the same queue Instagram's tray would give it", async ({
    page,
    ext,
  }) => {
    await blockWrites(page);
    await ext.set({ instagram: ["suggestedPosts"] });
    await page.goto(FOLLOWING_FEED, { waitUntil: "domcontentloaded" });
    const tray = await storyTray(page);
    test.skip(tray.length === 0, "nobody you follow has a story right now");
    await dismissPopups(page);
    const row = await rowStories(page, tray);
    // Both kinds of click, where the row has them: unseen, then seen.
    const clicks = [row.find((s) => s.unseen), row.find((s) => !s.unseen)].filter(
      (s): s is TrayStory => s !== undefined,
    );
    for (const story of clicks) {
      const query = nextViewerQuery(page);
      await page.locator(`#ct-stories a[href="/stories/${story.username}/"]`).click();
      const { mode, reelIds } = await query;
      expect(mode).toBe("gallery");
      const queued = reelIds.map((id) => tray.find((t) => t.id === id)?.username ?? id);
      expect(queued, `queue for ${story.username}`).toEqual(expectedQueue(row, story));
      await page.getByRole("button", { name: "Close" }).first().click();
      await expect(page).toHaveURL(FOLLOWING_FEED);
    }
  });

  test("the right arrow goes on to the next person, who is shown at the side", async ({
    page,
    ext,
  }) => {
    await blockWrites(page);
    await ext.set({ instagram: ["suggestedPosts"] });
    await page.goto(FOLLOWING_FEED, { waitUntil: "domcontentloaded" });
    const tray = await storyTray(page);
    await dismissPopups(page);
    const row = tray.length > 0 ? await rowStories(page, tray) : [];
    // A story with someone after it in its queue.
    const story = row.find((s) => {
      const queue = expectedQueue(row, s);
      return queue.indexOf(s.username) < queue.length - 1;
    });
    test.skip(!story, "no story in the row has another queued after it");
    if (!story) return;
    const queue = expectedQueue(row, story);
    const next = queue[queue.indexOf(story.username) + 1];

    await page.locator(`#ct-stories a[href="/stories/${story.username}/"]`).click();
    await expect(page).toHaveURL(new RegExp(`/stories/${story.username}/`));
    // The previews beside the story link to those people's stories. The plain
    // viewer has none. Wait for the feed and its row to go first, since the
    // row links to the same place and the feed's posts carry the same name.
    await expect(page.locator("#ct-stories")).toHaveCount(0);
    await expect(page.locator(`a[href^="/stories/${next}/"]`).first()).toBeVisible();

    // Instagram can put sponsored stories between people, so step until the
    // next person's story shows or the viewer closes.
    for (let i = 0; i < 40; i++) {
      const path = new URL(page.url()).pathname;
      if (path.startsWith(`/stories/${next}/`) || !path.startsWith("/stories/")) break;
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(500);
    }
    await expect(page).toHaveURL(new RegExp(`/stories/${next}/`));
  });

  test("if Instagram's router can't be found, a story still opens on its own", async ({
    page,
    ext,
  }) => {
    await blockWrites(page);
    await ext.set({ instagram: ["suggestedPosts"] });
    await page.goto(FOLLOWING_FEED, { waitUntil: "domcontentloaded" });
    const tray = await storyTray(page);
    test.skip(tray.length === 0, "nobody you follow has a story right now");
    await dismissPopups(page);
    // Pretend Instagram renamed the module the router comes from.
    await page.evaluate(() => {
      const load = window.require;
      if (!load) throw new Error("Instagram's module loader is missing");
      // defineProperty, because the Node types in this project give window
      // a `require` of a different type.
      Object.defineProperty(window, "require", {
        value: function (this: unknown, ...args: [string]) {
          if (args[0] === "CometRouterDispatcherContext") throw new Error("no such module");
          return load.apply(this, args);
        },
      });
    });
    const story = page.locator("#ct-stories a").first();
    const href = await story.getAttribute("href");
    const query = nextViewerQuery(page);
    const loads = countPageLoads(page);

    await story.click();
    expect((await query).mode).toBe("standalone");
    await expect(page).toHaveURL(`https://www.instagram.com${href}`);
    await expect(page.getByRole("button", { name: "Close" }).first()).toBeVisible();
    expect(loads()).toBe(0);
  });
});

// Below about 768px wide Instagram moves the nav to the bottom and the
// Following title into a top bar outside `main`.
test.describe("instagram following feed, narrow window", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 900 });
  });

  test("the stories row sits above the posts and the Back arrow is gone", async ({
    page,
    ext,
  }) => {
    await ext.set({ instagram: ["suggestedPosts"] });
    await openHome(page);
    await expect(page).toHaveURL(FOLLOWING_FEED);
    const title = page.locator('a[href="/?variant=home"]');
    await expect(title).toBeVisible();
    await expect(page.locator(FOLLOWING_TITLE)).toHaveCount(0);
    await expect(title.locator('svg[aria-label="Back"]')).toBeHidden();

    const tray = await storyTray(page);
    test.skip(tray.length === 0, "nobody you follow has a story right now");
    const row = page.locator("#ct-stories");
    await expect(row.locator("a")).toHaveCount(tray.length);
    const post = page.locator("main article").first();
    await expect(post).toBeVisible();
    const rowBox = (await row.boundingBox())!;
    const postBox = (await post.boundingBox())!;
    expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(postBox.y);
  });

  test("with every post hidden, the stories row is at the top", async ({ page, ext }) => {
    await ext.set({ instagram: ["homeFeed"] });
    await page.goto(FOLLOWING_FEED, { waitUntil: "domcontentloaded" });
    const tray = await storyTray(page);
    test.skip(tray.length === 0, "nobody you follow has a story right now");
    const row = page.locator("#ct-stories");
    await expect(row).toBeVisible();
    await expect(page.locator("main article").first()).toBeHidden();
    // Just under the top bar, not centred in the window.
    await expect.poll(async () => (await row.boundingBox())!.y).toBeLessThan(150);
  });
});

test.describe("instagram sidebar and nav", () => {
  test("a late sidebar footer never hides the feed", async ({ page, ext }) => {
    await ext.set({ instagram: ["sidebarSuggestions"] });
    await page.route(FOLLOWING_FEED, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<main><div>
          <article>Post <button>Follow</button></article>
          <aside><div>Suggested for you <a href="/explore/people/">See all</a></div></aside>
        </div></main>`,
      }),
    );
    await page.goto(FOLLOWING_FEED);
    await expectApplied(page, ["sidebarSuggestions"]);
    const post = page.locator("article");
    // Wait for the first feed scan before adding the footer.
    await expect(post).toHaveAttribute("data-ct-suggested", "");
    await expect(post).toBeVisible();

    await page.locator("aside").evaluate((aside) => {
      const footer = document.createElement("a");
      footer.href = "https://about.instagram.com/";
      aside.append(footer);
    });
    await expect(page.locator("aside div")).toHaveAttribute("data-ct-sidebar-suggestions", "");
    await expect(page.locator("aside div")).toBeHidden();
    await expect(post).toBeVisible();

    await page.locator("aside > a").evaluate((footer) => footer.remove());
    await expect(page.locator("aside div")).toBeVisible();
    await expect(post).toBeVisible();
  });

  test("suggested for you sidebar", async ({ page, ext }) => {
    await openHome(page);
    const block = page.locator("[data-ct-sidebar-suggestions]");
    await block.first().waitFor({ state: "attached" });
    await expect(block).toContainText("Suggested for you");
    // Your own account row and the footer are outside the hidden block.
    await expect(block.locator('a[href^="https://about.instagram.com"]')).toHaveCount(0);
    await expectToggleHides(page, ext, "instagram", ["sidebarSuggestions"], block);
  });

  test("reels nav link", async ({ page, ext }) => {
    await openHome(page);
    await expectToggleHides(page, ext, "instagram", ["reels"], page.locator('a[href="/reels/"]'));
  });

  test("explore nav link", async ({ page, ext }) => {
    await openHome(page);
    await expectToggleHides(page, ext, "instagram", ["explore"], page.locator('a[href="/explore/"]'));
  });

  test("nav item is hidden whole, not just its link", async ({ page, ext }) => {
    await ext.set({ instagram: ["reels"] });
    await openHome(page);
    const item = page.locator('[data-ct-nav="reels"]').first();
    await expect(item).toBeHidden();
    // The item must not have swallowed its neighbours.
    await expect(item.locator('a[href="/explore/"]')).toHaveCount(0);
    await expect(page.locator('a[href="/explore/"]').first()).toBeVisible();
  });

  for (const [id, url] of [
    ["reels", "https://www.instagram.com/reels/"],
    ["explore", "https://www.instagram.com/explore/"],
  ] as const) {
    test(`${id} page is blanked`, async ({ page, ext }) => {
      await ext.set({ instagram: [id] });
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await dismissPopups(page);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.ctPage))
        .toBe(id);
      const shown = await page
        .locator("main > *")
        .evaluateAll((els) => els.filter((e) => e.checkVisibility()).length);
      expect(shown).toBe(0);
      await ext.set({ instagram: [] });
      await expect(page.locator("main > *").first()).toBeVisible();
    });
  }

  test("site switch off removes everything", async ({ page, ext }) => {
    await ext.set({ instagram: ["homeFeed", "reels"] }, ["instagram"]);
    await openHome(page);
    await expectApplied(page, []);
    await expect(page.locator("main article").first()).toBeVisible();
  });
});
