// "Request a feature" and "Report a bug" open a Google Form with a few
// details filled in: the extension version, the browser, and which toggles
// are on. Nothing about what the user watches or follows is included, and
// they can edit or delete every field before sending. The details are in the
// form link's query string, so Google sees them when the tab opens; the
// developer only gets them if the user presses Submit.
//
// scripts/feedback-form.gs creates the form and prints the values for
// src/feedback.json (see README, "Feedback form").
import { SITES, type Settings, type SiteId } from "./settings";

export interface FeedbackConfig {
  /** The form's published link, ending in /viewform. */
  formUrl: string;
  /** The entry.N parameter for each pre-filled question. */
  entries: Record<"type" | "site" | "version" | "browser" | "settings", string>;
}

export type FeedbackKind = "bug" | "feature";

/** Choice labels in the form. They must match scripts/feedback-form.gs. */
export const FEEDBACK_CHOICES: Record<FeedbackKind, string> = {
  bug: "Bug report",
  feature: "Feature request",
};

export interface FeedbackDetails {
  site?: SiteId;
  version: string;
  browser: string;
  settings: string;
}

export function feedbackConfigured(config: FeedbackConfig): boolean {
  return (
    /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/.test(config.formUrl) &&
    Object.values(config.entries).every((id) => /^entry\.\d+$/.test(id))
  );
}

/** The form link with the type and details filled in. Only call it when
 * feedbackConfigured(config) is true. */
export function feedbackUrl(
  config: FeedbackConfig,
  kind: FeedbackKind,
  details: FeedbackDetails,
): string {
  const url = new URL(config.formUrl);
  url.searchParams.set("usp", "pp_url");
  const { entries } = config;
  url.searchParams.set(entries.type, FEEDBACK_CHOICES[kind]);
  const site = SITES.find((s) => s.id === details.site);
  if (site) url.searchParams.set(entries.site, site.label);
  url.searchParams.set(entries.version, details.version);
  url.searchParams.set(entries.browser, details.browser);
  url.searchParams.set(entries.settings, details.settings);
  return url.toString();
}

/** Which toggles are switched on, one line per site, e.g.
 * "YouTube (on): homeFeed, shorts". Only the toggles the user turned on
 * themselves are listed, not the children a parent covers. */
export function describeSettings(settings: Settings): string {
  return SITES.map((site) => {
    const s = settings[site.id];
    const on = Object.keys(s.toggles).filter((id) => s.toggles[id]);
    return `${site.label} (${s.enabled ? "on" : "off"}): ${on.join(", ") || "nothing"}`;
  }).join("\n");
}

interface UABrand {
  brand: string;
  version: string;
}
interface UAData {
  brands: UABrand[];
  platform: string;
  getHighEntropyValues(hints: string[]): Promise<{
    fullVersionList?: UABrand[];
    platformVersion?: string;
  }>;
}

/** The browser and OS, e.g. "Brave 143.0.7499.110, Chromium 143.0.7499.110
 * on macOS 15.6.1". Falls back to the user agent string. */
export async function describeBrowser(): Promise<string> {
  const nav = navigator as Navigator & { userAgentData?: UAData; brave?: unknown };
  const ua = nav.userAgentData;
  if (!ua) return navigator.userAgent;
  let brands = ua.brands;
  let platformVersion = "";
  try {
    const high = await ua.getHighEntropyValues(["fullVersionList", "platformVersion"]);
    brands = high.fullVersionList ?? brands;
    platformVersion = high.platformVersion ?? "";
  } catch {
    // Low-entropy brands are enough.
  }
  // Browsers add a made-up brand such as "Not_A Brand" so sites don't
  // depend on the list's contents. Drop it.
  const real = brands.filter((b) => !/not.?a.?brand/i.test(b.brand));
  const names = real.map((b) => `${b.brand} ${b.version}`);
  if (nav.brave && !real.some((b) => b.brand === "Brave")) names.unshift("Brave");
  return `${names.join(", ")} on ${ua.platform} ${platformVersion}`.trim();
}
