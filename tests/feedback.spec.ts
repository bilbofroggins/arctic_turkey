import feedbackConfig from "../src/feedback.json" with { type: "json" };
import {
  describeSettings,
  feedbackConfigured,
  feedbackUrl,
  type FeedbackConfig,
} from "../src/feedback";
import { defaultSettings } from "../src/settings";
import { expect, test } from "./fixtures";

const FAKE: FeedbackConfig = {
  formUrl: "https://docs.google.com/forms/d/e/1FAIpQLSexample/viewform",
  entries: {
    type: "entry.1",
    site: "entry.2",
    version: "entry.3",
    browser: "entry.4",
    settings: "entry.5",
  },
};

test.describe("feedback link", () => {
  test("is only offered once a real form is configured", () => {
    expect(feedbackConfigured(FAKE)).toBe(true);
    expect(feedbackConfigured({ ...FAKE, formUrl: "" })).toBe(false);
    expect(feedbackConfigured({ ...FAKE, formUrl: "https://example.com/viewform" })).toBe(false);
    expect(feedbackConfigured({ ...FAKE, entries: { ...FAKE.entries, site: "" } })).toBe(false);
  });

  test("fills in the type, site and details", () => {
    const url = new URL(
      feedbackUrl(FAKE, "bug", {
        site: "instagram",
        version: "0.1.0",
        browser: "Brave 143 on macOS 15",
        settings: "YouTube (on): shorts",
      }),
    );
    expect(url.origin + url.pathname).toBe(FAKE.formUrl);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      usp: "pp_url",
      "entry.1": "Bug report",
      "entry.2": "Instagram",
      "entry.3": "0.1.0",
      "entry.4": "Brave 143 on macOS 15",
      "entry.5": "YouTube (on): shorts",
    });
    expect(new URL(feedbackUrl(FAKE, "feature", { version: "", browser: "", settings: "" }))
      .searchParams.get("entry.1")).toBe("Feature request");
  });

  test("describes only the toggles the user switched on", () => {
    const s = defaultSettings();
    s.youtube.toggles.sidebar = true;
    s.youtube.toggles.shorts = true;
    s.instagram.enabled = false;
    s.instagram.toggles.reels = true;
    expect(describeSettings(s)).toBe(
      "YouTube (on): sidebar, shorts\nInstagram (off): reels",
    );
    expect(describeSettings(defaultSettings())).toBe(
      "YouTube (on): nothing\nInstagram (on): nothing",
    );
  });
});

test.describe("donate button in the popup", () => {
  test("opens the Ko-fi page in a new tab", async ({ page, ext }) => {
    await page.goto(`chrome-extension://${ext.id}/popup.html`);
    const donate = page.getByRole("link", { name: "Donate" });
    await expect(donate).toBeVisible();
    const [tab] = await Promise.all([page.context().waitForEvent("page"), donate.click()]);
    // Ko-fi sits behind a bot check, so only the address is checked.
    await expect.poll(() => tab.url()).toContain("ko-fi.com/bilbofroggins");
    await tab.close();
  });
});

test.describe("feedback buttons in the popup", () => {
  test("are hidden until the form is set up", async ({ page, ext }) => {
    test.skip(feedbackConfigured(feedbackConfig), "the form is set up");
    await page.goto(`chrome-extension://${ext.id}/popup.html`);
    await expect(page.locator("#tab-blocker")).toBeVisible();
    await expect(page.locator("#feedback")).toBeHidden();
  });

  for (const [button, choice] of [
    ["Report a bug", "Bug report"],
    ["Request a feature", "Feature request"],
  ] as const) {
    test(`"${button}" opens the form filled in`, async ({ page, ext }) => {
      test.skip(!feedbackConfigured(feedbackConfig), "src/feedback.json has no form yet");
      await ext.set({ youtube: ["shorts", "comments"] });
      await page.goto(`chrome-extension://${ext.id}/popup.html`);
      await page.locator("#open-instagram").click();

      const [form] = await Promise.all([
        page.context().waitForEvent("page"),
        page.getByRole("button", { name: button }).click(),
      ]);
      await form.waitForLoadState("domcontentloaded");
      // The form's own script strips the query string from the address bar
      // once it loads. The navigation timing entry keeps the URL it was
      // opened with.
      const openedWith = await form.evaluate(
        () => performance.getEntriesByType("navigation")[0]?.name ?? "",
      );
      const params = new URL(openedWith).searchParams;
      const { entries } = feedbackConfig;
      expect(params.get(entries.type)).toBe(choice);
      expect(params.get(entries.site)).toBe("Instagram");
      expect(params.get(entries.version)).toMatch(/^\d+\.\d+\.\d+$/);
      expect(params.get(entries.browser)).toMatch(/Chrom/);
      expect(params.get(entries.settings)).toContain("YouTube (on): shorts, comments");

      // The live form shows the answers.
      await expect(form.getByRole("radio", { name: choice })).toHaveAttribute("aria-checked", "true");
      await expect(form.getByRole("radio", { name: "Instagram" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(form.locator("textarea").last()).toHaveValue(/YouTube \(on\): shorts, comments/);
      await form.close();
    });
  }
});
