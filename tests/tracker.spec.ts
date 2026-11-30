import type { Page } from "@playwright/test";
import {
  addSpan,
  dayKey,
  daysCounted,
  formatDuration,
  lastDays,
  matchDomain,
  MAX_GAP_MS,
  normalizeTracker,
  parseDomain,
  pruneLog,
  spanEnd,
  summarize,
  type TimeLog,
} from "../src/tracker";
import { expect, test } from "./fixtures";

const MIN = 60_000;
const HOUR = 60 * MIN;

test.describe("tracker: counting rules", () => {
  test("reads a domain out of whatever the user types", () => {
    expect(parseDomain("reddit.com")).toBe("reddit.com");
    expect(parseDomain("  https://www.Reddit.com/r/foo?x=1 ")).toBe("reddit.com");
    expect(parseDomain("*.reddit.com")).toBe("reddit.com");
    expect(parseDomain("old.reddit.com")).toBe("old.reddit.com");
    expect(parseDomain("news.ycombinator.com/")).toBe("news.ycombinator.com");
    expect(parseDomain("reddit.com.")).toBe("reddit.com");
    for (const bad of ["", "reddit", "localhost", "192.168.0.1", "ftp://x.com", "file:///a/b", "a b.com"]) {
      expect(parseDomain(bad), bad).toBeUndefined();
    }
  });

  test("a page counts toward the most specific tracked domain", () => {
    const domains = ["youtube.com", "music.youtube.com", "reddit.com"];
    expect(matchDomain("www.youtube.com", domains)).toBe("youtube.com");
    expect(matchDomain("youtube.com", domains)).toBe("youtube.com");
    expect(matchDomain("music.youtube.com", domains)).toBe("music.youtube.com");
    expect(matchDomain("old.reddit.com", domains)).toBe("reddit.com");
    // A domain that only ends with the same letters isn't a subdomain.
    expect(matchDomain("notreddit.com", domains)).toBeUndefined();
    expect(matchDomain(undefined, domains)).toBeUndefined();
  });

  test("time is split at midnight", () => {
    const log: TimeLog = {};
    const start = new Date(2026, 2, 1, 23, 50).getTime();
    addSpan(log, "reddit.com", start, start + 20 * MIN);
    expect(log).toEqual({
      "2026-03-01": { "reddit.com": 10 * MIN },
      "2026-03-02": { "reddit.com": 10 * MIN },
    });
    addSpan(log, "reddit.com", start, start + 5 * MIN);
    expect(log["2026-03-01"]["reddit.com"]).toBe(15 * MIN);
  });

  test("a span that wasn't closed counts at most a few minutes", () => {
    const span = { domain: "reddit.com", start: 1_000_000 };
    expect(spanEnd(span, span.start + MIN)).toBe(span.start + MIN);
    // The browser was closed or asleep: don't count the whole gap.
    expect(spanEnd(span, span.start + 5 * HOUR)).toBe(span.start + MAX_GAP_MS);
    // A clock that went backwards counts nothing.
    expect(spanEnd(span, span.start - MIN)).toBe(span.start);
  });

  test("totals, per-site totals and per-day totals for a period", () => {
    const days = ["2026-03-01", "2026-03-02", "2026-03-03"];
    const log: TimeLog = {
      "2026-02-28": { "youtube.com": 9 * HOUR },
      "2026-03-01": { "youtube.com": HOUR, "reddit.com": 0 },
      "2026-03-03": { "reddit.com": 2 * HOUR, "youtube.com": 30 * MIN },
    };
    expect(summarize(log, days)).toEqual({
      total: 3.5 * HOUR,
      byDomain: [
        ["reddit.com", 2 * HOUR],
        ["youtube.com", 1.5 * HOUR],
      ],
      byDay: [HOUR, 0, 2.5 * HOUR],
    });
    // The average covers the days since tracking started, not before.
    expect(daysCounted(log, days)).toBe(3);
    expect(daysCounted({ "2026-03-02": { "reddit.com": MIN } }, days)).toBe(2);
    expect(daysCounted({}, days)).toBe(3);
  });

  test("the last n days end today", () => {
    const now = new Date(2026, 0, 2, 15).getTime();
    expect(lastDays(now, 3)).toEqual(["2025-12-31", "2026-01-01", "2026-01-02"]);
    expect(dayKey(now)).toBe("2026-01-02");
  });

  test("old days are dropped after a year", () => {
    const now = new Date(2026, 5, 1).getTime();
    const log: TimeLog = { "2025-01-01": { "a.com": 1 }, "2026-05-31": { "a.com": 1 } };
    pruneLog(log, now);
    expect(Object.keys(log)).toEqual(["2026-05-31"]);
  });

  test("durations read naturally", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(45_000)).toBe("45s");
    expect(formatDuration(12 * MIN + 59_000)).toBe("12m");
    expect(formatDuration(HOUR + 5 * MIN)).toBe("1h 05m");
    expect(formatDuration(25 * HOUR)).toBe("25h 00m");
  });

  test("stored settings are cleaned up", () => {
    expect(normalizeTracker(undefined)).toEqual({
      enabled: false,
      sites: { youtube: true, instagram: true },
      domains: [],
    });
    expect(
      normalizeTracker({
        enabled: true,
        sites: { youtube: false, tiktok: true },
        domains: ["Reddit.com", "reddit.com", "not a domain", 7],
      }),
    ).toEqual({ enabled: true, sites: { youtube: false, instagram: true }, domains: ["reddit.com"] });
  });
});

/** A log with time on today, two days ago and twenty days ago. */
function sampleLog(): TimeLog {
  const days = lastDays(Date.now(), 30);
  return {
    [days[29]]: { "youtube.com": 30 * MIN, "instagram.com": MIN },
    [days[27]]: { "youtube.com": HOUR, "reddit.com": 10 * MIN },
    [days[9]]: { "youtube.com": 2 * HOUR },
  };
}

async function openTracker(page: Page, extId: string): Promise<void> {
  await page.goto(`chrome-extension://${extId}/popup.html`);
  await page.locator("#tab-tracker").click();
  await expect(page.locator("#panel-tracker")).toBeVisible();
}

const usage = (page: Page) =>
  page.locator("#tracker-usage .usage-row").evaluateAll((rows) =>
    rows.map((r) => [
      r.querySelector(".usage-name")?.textContent,
      r.querySelector(".usage-time")?.textContent,
    ]),
  );

test.describe("popup: tracker", () => {
  test("is off until switched on", async ({ page, ext }) => {
    await openTracker(page, ext.id);
    const enabled = page.getByLabel("Track time");
    await expect(enabled).not.toBeChecked();
    await expect(page.locator("#tracker-stats")).toBeHidden();
    await expect(page.locator("#tracker-sites")).toBeHidden();
    await expect(page.locator("#clear-history")).toBeHidden();

    await enabled.check();
    await expect.poll(async () => (await ext.getTracker())?.enabled).toBe(true);
    await expect(page.locator("#tracker-total")).toHaveText("0s");
    await expect(page.getByText("No time recorded for this period.")).toBeVisible();
    await expect(page.getByLabel("Track YouTube")).toBeChecked();
    await expect(page.getByLabel("Track Instagram")).toBeChecked();

    await page.getByLabel("Track Instagram").uncheck();
    await expect.poll(async () => (await ext.getTracker())?.sites.instagram).toBe(false);
  });

  test("shows the time for each period", async ({ page, ext }) => {
    await ext.setTracker({ enabled: true }, sampleLog());
    await openTracker(page, ext.id);
    const total = page.locator("#tracker-total");
    const average = page.locator("#tracker-average");
    const bars = page.locator("#tracker-chart .day");

    await expect(page.locator("#period-today")).toHaveAttribute("aria-pressed", "true");
    await expect(total).toHaveText("31m");
    await expect(average).toHaveText("");
    await expect(page.locator("#tracker-chart")).toBeHidden();
    expect(await usage(page)).toEqual([
      ["YouTube", "30m"],
      ["Instagram", "1m"],
    ]);

    await page.locator("#period-week").click();
    await expect(total).toHaveText("1h 41m");
    // 101 minutes over 7 days.
    await expect(average).toHaveText(" · 14m/day");
    await expect(bars).toHaveCount(7);
    expect(await usage(page)).toEqual([
      ["YouTube", "1h 30m"],
      ["reddit.com", "10m"],
      ["Instagram", "1m"],
    ]);

    await page.locator("#period-month").click();
    await expect(total).toHaveText("3h 41m");
    // Tracking started 20 days ago, so 221 minutes over 21 days.
    await expect(average).toHaveText(" · 10m/day");
    await expect(bars).toHaveCount(30);

    // The period is remembered.
    await page.reload();
    await expect(page.locator("#period-month")).toHaveAttribute("aria-pressed", "true");
  });

  test("keeps showing past time after the tracker is switched off", async ({ page, ext }) => {
    await ext.setTracker({ enabled: false }, sampleLog());
    await openTracker(page, ext.id);
    await expect(page.locator("#tracker-total")).toHaveText("31m");
    await expect(page.locator("#tracker-sites")).toBeHidden();
    await expect(page.locator("#clear-history")).toBeVisible();
  });

  test("adds and removes the user's own sites", async ({ page, ext }) => {
    await ext.setTracker({ enabled: true });
    await openTracker(page, ext.id);
    const input = page.getByLabel("Site to track");
    const add = page.getByRole("button", { name: "Add", exact: true });
    const error = page.locator("#domain-error");

    await input.fill("https://www.Reddit.com/r/foo");
    await add.click();
    // Chrome now asks for access to the site. A test can't answer that
    // prompt, so the site stays listed as not counted yet.
    const row = page.locator('#tracked-sites li[data-domain="reddit.com"]');
    await expect(row).toContainText("No access yet");
    await expect(row.getByRole("button", { name: "Allow access to reddit.com" })).toBeVisible();
    await expect(input).toHaveValue("");
    await expect.poll(async () => (await ext.getTracker())?.domains).toEqual(["reddit.com"]);

    await input.fill("reddit.com");
    await add.click();
    await expect(error).toHaveText("reddit.com is already in the list.");
    await input.fill("youtube.com");
    await input.press("Enter");
    await expect(error).toHaveText("YouTube is already in the list. Use its switch above.");
    await input.fill("reddit");
    await add.click();
    await expect(error).toHaveText("That doesn't look like a domain. Try something like reddit.com.");

    await row.getByRole("button", { name: "Stop tracking reddit.com" }).click();
    await expect(row).toHaveCount(0);
    await expect.poll(async () => (await ext.getTracker())?.domains).toEqual([]);
  });

  test("clearing history asks twice", async ({ page, ext }) => {
    await ext.setTracker({ enabled: true }, sampleLog());
    await openTracker(page, ext.id);
    const clear = page.locator("#clear-history");
    await clear.click();
    await expect(clear).toHaveText("Click again to delete all tracked time");
    expect(Object.keys(await ext.getLog())).toHaveLength(3);

    await clear.click();
    await expect.poll(async () => ext.getLog()).toEqual({});
    await expect(page.locator("#tracker-total")).toHaveText("0s");
    await expect(clear).toBeHidden();
  });
});

test.describe("tracker: counting", () => {
  const today = (): string => dayKey(Date.now());

  test("counts time while a tracked site is the active tab", async ({ page, ext }) => {
    await ext.setTracker({ enabled: true });
    await page.goto("https://www.youtube.com/", { waitUntil: "domcontentloaded" });
    await page.bringToFront();
    await expect.poll(async () => (await ext.getSpan())?.domain).toBe("youtube.com");
    await page.waitForTimeout(1500);

    // Leaving the site closes the span and writes its time.
    await page.goto("about:blank");
    await expect.poll(ext.getSpan).toBeNull();
    const counted = (await ext.getLog())[today()]?.["youtube.com"] ?? 0;
    expect(counted).toBeGreaterThan(1000);
    expect(counted).toBeLessThan(MAX_GAP_MS);
  });

  test("counts nothing while off, or for a site that's switched off", async ({ page, ext }) => {
    await page.goto("https://www.youtube.com/", { waitUntil: "domcontentloaded" });
    await page.bringToFront();
    await page.waitForTimeout(1500);
    expect(await ext.getSpan()).toBeNull();

    await ext.setTracker({ enabled: true, sites: { youtube: false, instagram: true } });
    await page.waitForTimeout(1500);
    expect(await ext.getSpan()).toBeNull();

    // Switching the site on starts counting without reloading the page.
    await ext.setTracker({ enabled: true });
    await expect.poll(async () => (await ext.getSpan())?.domain).toBe("youtube.com");

    await ext.setTracker({ enabled: false });
    await expect.poll(ext.getSpan).toBeNull();
    expect((await ext.getLog())[today()]?.["youtube.com"]).toBeGreaterThan(0);
  });
});
