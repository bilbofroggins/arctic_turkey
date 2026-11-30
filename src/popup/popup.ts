// Toolbar popup. Two tabs: Blocker (the sites and their toggles) and Tracker
// (the optional time tracker). Every change is saved at once, and the content
// scripts pick it up through chrome.storage.onChanged, so the page updates
// without a reload.
import { loadSettings } from "../settings";
import feedbackConfig from "../feedback.json";
import {
  describeBrowser,
  describeSettings,
  feedbackConfigured,
  feedbackUrl,
  type FeedbackKind,
} from "../feedback";
import { blockerSettings, blockerSite, initBlocker, setBlockerSettings } from "./blocker-tab";
import { initTracker } from "./tracker-tab";
import { byId } from "./dom";

type Tab = "blocker" | "tracker";
const TABS: Tab[] = ["blocker", "tracker"];
const LAST_TAB_KEY = "popupLastTab";

let selectedTab: Tab = "blocker";

function selectTab(id: Tab): void {
  for (const tab of TABS) {
    const selected = tab === id;
    const button = byId(`tab-${tab}`);
    button.ariaSelected = String(selected);
    button.tabIndex = selected ? 0 : -1;
    byId(`panel-${tab}`).hidden = !selected;
  }
  selectedTab = id;
  void chrome.storage.local.set({ [LAST_TAB_KEY]: id });
}

function setUpTabs(): void {
  for (const tab of TABS) {
    const button = byId(`tab-${tab}`);
    button.addEventListener("click", () => selectTab(tab));
    // Arrow keys move between tabs, as in any tab list.
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const step = event.key === "ArrowRight" ? 1 : -1;
      const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
      selectTab(next);
      byId(`tab-${next}`).focus();
    });
  }
}

/** Opens the feedback form in a new tab, filled in with the site whose page
 * is showing, if any. */
async function openFeedback(kind: FeedbackKind): Promise<void> {
  const url = feedbackUrl(feedbackConfig, kind, {
    site: selectedTab === "blocker" ? blockerSite() : undefined,
    version: chrome.runtime.getManifest().version,
    browser: await describeBrowser(),
    settings: describeSettings(blockerSettings()),
  });
  await chrome.tabs.create({ url });
  window.close();
}

function setUpFeedback(): void {
  if (!feedbackConfigured(feedbackConfig)) return;
  byId("feedback").hidden = false;
  byId("request-feature").addEventListener("click", () => void openFeedback("feature"));
  byId("report-bug").addEventListener("click", () => void openFeedback("bug"));
}

async function main(): Promise<void> {
  setUpTabs();
  await Promise.all([
    loadSettings().then((s) => initBlocker(byId("panel-blocker"), s)),
    initTracker(byId("panel-tracker")),
  ]);
  setUpFeedback();

  const stored = (await chrome.storage.local.get(LAST_TAB_KEY))[LAST_TAB_KEY];
  selectTab(TABS.includes(stored as Tab) ? (stored as Tab) : "blocker");

  // Keep in step if settings change elsewhere, e.g. in a second window.
  chrome.storage.onChanged.addListener(async (_changes, area) => {
    if (area !== "sync") return;
    setBlockerSettings(await loadSettings());
  });
}

void main();
