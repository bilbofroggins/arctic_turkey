import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { resolve } from "node:path";
import { defaultSettings, type Settings, type SiteId } from "../src/settings";
import {
  defaultTracker,
  type OpenSpan,
  type TimeLog,
  type TrackerConfig,
} from "../src/tracker";

const root = resolve(import.meta.dirname, "..");
export const PROFILE = resolve(root, ".profile");
export const DIST = resolve(root, "dist");

export interface Ext {
  id: string;
  /** Replaces all settings: the listed toggles on, everything else off.
   * Sites listed in `disabled` get their site switch turned off. */
  set(on: Partial<Record<SiteId, string[]>>, disabled?: SiteId[]): Promise<void>;
  get(): Promise<Settings>;
  /** Replaces the tracker settings, on top of the defaults. */
  setTracker(config: Partial<TrackerConfig>, log?: TimeLog): Promise<void>;
  getTracker(): Promise<TrackerConfig | undefined>;
  getLog(): Promise<TimeLog>;
  /** The span the service worker is counting, if any. */
  getSpan(): Promise<OpenSpan | null>;
}

interface WorkerFixtures {
  ctx: BrowserContext;
  extId: string;
  control: Page;
}

export const test = base.extend<{ page: Page; ext: Ext }, WorkerFixtures>({
  ctx: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const ctx = await chromium.launchPersistentContext(PROFILE, {
        channel: "chromium",
        headless: !process.env.HEADED,
        viewport: { width: 1400, height: 900 },
        args: [
          `--disable-extensions-except=${DIST}`,
          `--load-extension=${DIST}`,
          // Lets videos start without a click, so end-screen tests can run.
          "--autoplay-policy=no-user-gesture-required",
        ],
      });
      await use(ctx);
      await ctx.close();
    },
    { scope: "worker" },
  ],

  extId: [
    async ({ ctx }, use) => {
      let [sw] = ctx.serviceWorkers();
      sw ??= await ctx.waitForEvent("serviceworker");
      await use(new URL(sw.url()).host);
    },
    { scope: "worker" },
  ],

  // An extension page kept open to read and write chrome.storage. The service
  // worker itself can be shut down when idle, so it is not used for this.
  control: [
    async ({ ctx, extId }, use) => {
      const page = await ctx.newPage();
      await page.goto(`chrome-extension://${extId}/popup.html`);
      await use(page);
      await page.close();
    },
    { scope: "worker" },
  ],

  page: async ({ ctx }, use) => {
    const page = await ctx.newPage();
    await use(page);
    await page.close();
  },

  ext: async ({ control, extId }, use) => {
    // Every test starts from the defaults, whatever the last one left behind:
    // default settings, the tracker off with no history, and the popup on
    // its first tab.
    await control.evaluate(async (s) => {
      await chrome.storage.local.clear();
      await chrome.storage.sync.set({ settings: s });
    }, defaultSettings());
    const getSpan = (): Promise<OpenSpan | null> =>
      control.evaluate(
        async () => ((await chrome.storage.session.get("trackerSpan")).trackerSpan ?? null) as OpenSpan | null,
      );
    // Turning the tracker off closes any open span, which writes its time to
    // the log. Wait for that, then empty the log again.
    await expect.poll(getSpan).toBeNull();
    await control.evaluate(() => chrome.storage.local.remove("trackerTime"));
    await use({
      id: extId,
      async set(on, disabled = []) {
        const settings = defaultSettings();
        for (const [site, ids] of Object.entries(on) as [SiteId, string[]][]) {
          for (const id of ids) {
            if (!(id in settings[site].toggles)) throw new Error(`unknown toggle ${site}.${id}`);
            settings[site].toggles[id] = true;
          }
        }
        for (const site of disabled) settings[site].enabled = false;
        await control.evaluate((s) => chrome.storage.sync.set({ settings: s }), settings);
      },
      async get() {
        return control.evaluate(
          async () => (await chrome.storage.sync.get("settings")).settings as Settings,
        );
      },
      async setTracker(config, log) {
        const full = { ...defaultTracker(), ...config };
        const items: Record<string, unknown> = { tracker: full };
        if (log) items.trackerTime = log;
        await control.evaluate((i) => chrome.storage.local.set(i), items);
      },
      async getTracker() {
        return control.evaluate(
          async () => (await chrome.storage.local.get("tracker")).tracker as TrackerConfig | undefined,
        );
      },
      async getLog() {
        return control.evaluate(
          async () => ((await chrome.storage.local.get("trackerTime")).trackerTime ?? {}) as TimeLog,
        );
      },
      getSpan,
    });
  },
});

export { expect };

/** Waits until the content script has applied exactly these toggle ids. */
export async function expectApplied(page: Page, ids: string[]): Promise<void> {
  const want = [...ids].sort().join(" ");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.getAttribute("data-cold-turkey") ?? ""))
    .toBe(want);
}

/** The core check for a CSS-driven toggle. With the toggle off the target
 * must be visible, which proves the selector still matches YouTube's or
 * Instagram's current page. With it on, the target must be hidden. Switching
 * it off again must bring the target back without a reload. */
export async function expectToggleHides(
  page: Page,
  ext: Ext,
  site: SiteId,
  ids: string[],
  target: Locator,
): Promise<void> {
  await ext.set({ [site]: [] });
  await expectApplied(page, []);
  await expect(target.first()).toBeVisible();

  await ext.set({ [site]: ids });
  await expect(target.first()).toBeHidden();
  const visible = await target.evaluateAll((els) => els.filter((e) => e.checkVisibility()).length);
  expect(visible, "every matching element should be hidden").toBe(0);

  await ext.set({ [site]: [] });
  await expect(target.first()).toBeVisible();
}

/** Waits for a YouTube video to be playing its own content, skipping or
 * sitting out any ads first. */
export async function waitForVideo(page: Page): Promise<void> {
  await page.locator("#movie_player").waitFor();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const player = document.querySelector("#movie_player") as
            | (HTMLElement & { getPlayerState?: () => number })
            | null;
          (
            document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button-modern") as
              | HTMLElement
              | null
          )?.click();
          if (!player) return "waiting";
          if (player.classList.contains("ad-showing")) {
            // Unskippable ads can run for minutes. Jump the ad to its end.
            const video = player.querySelector("video");
            if (video && Number.isFinite(video.duration)) video.currentTime = video.duration;
            return "ad";
          }
          return player.getPlayerState?.() === 1 ? "playing" : "waiting";
        }),
      { timeout: 75_000, intervals: [1000] },
    )
    .toBe("playing");
}
