// Toolbar popup: one tab per site, each with the site switch and the toggle
// tree. Every change is saved at once, and the content scripts pick it up
// through chrome.storage.onChanged, so the page updates without a reload.
import {
  SITES,
  loadSettings,
  saveSettings,
  type Settings,
  type SiteDef,
  type SiteId,
  type ToggleDef,
} from "../settings";
import feedbackConfig from "../feedback.json";
import {
  describeBrowser,
  describeSettings,
  feedbackConfigured,
  feedbackUrl,
  type FeedbackKind,
} from "../feedback";

const LAST_TAB_KEY = "popupLastTab";

let settings: Settings;
let selectedSite: SiteId = "youtube";
const tabsEl = document.getElementById("tabs") as HTMLElement;
const panelsEl = document.getElementById("panels") as HTMLElement;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function switchInput(id: string, label: string): HTMLInputElement {
  return el("input", {
    type: "checkbox",
    id,
    className: "switch",
    ariaLabel: label,
  });
}

/** Builds a toggle row and, below it, the rows for its children. */
function toggleRow(site: SiteId, t: ToggleDef): HTMLElement {
  const inputId = `${site}-${t.id}`;
  const input = switchInput(inputId, t.label);
  input.dataset.site = site;
  input.dataset.toggle = t.id;
  input.addEventListener("change", () => {
    settings[site].toggles[t.id] = input.checked;
    void saveSettings(settings);
    render();
  });

  const text = el("label", { htmlFor: inputId, className: "label" }, t.label);
  if (t.hint) text.append(el("span", { className: "hint" }, t.hint));

  const item = el("li", { className: "item" }, el("div", { className: "row" }, text, input));
  if (t.children) {
    const list = el("ul", { className: "children" });
    for (const child of t.children) list.append(toggleRow(site, child));
    item.append(list);
  }
  return item;
}

function sitePanel(site: SiteDef): HTMLElement {
  const masterId = `${site.id}-enabled`;
  const master = switchInput(masterId, `${site.label} enabled`);
  master.dataset.site = site.id;
  master.dataset.master = "";
  master.addEventListener("change", () => {
    settings[site.id].enabled = master.checked;
    void saveSettings(settings);
    render();
  });

  const list = el("ul", { className: "toggles" });
  for (const t of site.toggles) list.append(toggleRow(site.id, t));

  return el(
    "section",
    { id: `panel-${site.id}`, className: "panel", role: "tabpanel", hidden: true },
    el(
      "div",
      { className: "row master" },
      el("label", { htmlFor: masterId, className: "label" }, `${site.label} enabled`),
      master,
    ),
    list,
  );
}

/** Syncs every switch with the settings. A child whose parent is on shows as
 * on and is disabled, since the parent already hides it. */
function render(): void {
  for (const site of SITES) {
    const s = settings[site.id];
    const master = document.getElementById(`${site.id}-enabled`) as HTMLInputElement;
    master.checked = s.enabled;
    document.getElementById(`panel-${site.id}`)?.classList.toggle("off", !s.enabled);

    const visit = (toggles: ToggleDef[], coveredByParent: boolean): void => {
      for (const t of toggles) {
        const input = document.getElementById(`${site.id}-${t.id}`) as HTMLInputElement;
        input.checked = coveredByParent || s.toggles[t.id];
        input.disabled = !s.enabled || coveredByParent;
        input.closest(".item")?.classList.toggle("covered", coveredByParent);
        if (t.children) visit(t.children, coveredByParent || s.toggles[t.id]);
      }
    };
    visit(site.toggles, false);
  }
}

function selectTab(id: SiteId): void {
  for (const site of SITES) {
    const selected = site.id === id;
    const tab = document.getElementById(`tab-${site.id}`) as HTMLButtonElement;
    tab.ariaSelected = String(selected);
    tab.tabIndex = selected ? 0 : -1;
    (document.getElementById(`panel-${site.id}`) as HTMLElement).hidden = !selected;
  }
  selectedSite = id;
  void chrome.storage.local.set({ [LAST_TAB_KEY]: id });
}

/** Opens the feedback form in a new tab, filled in for the site tab that's
 * showing. */
async function openFeedback(kind: FeedbackKind): Promise<void> {
  const url = feedbackUrl(feedbackConfig, kind, {
    site: selectedSite,
    version: chrome.runtime.getManifest().version,
    browser: await describeBrowser(),
    settings: describeSettings(settings),
  });
  await chrome.tabs.create({ url });
  window.close();
}

function setUpFeedback(): void {
  if (!feedbackConfigured(feedbackConfig)) return;
  (document.getElementById("feedback") as HTMLElement).hidden = false;
  document
    .getElementById("request-feature")
    ?.addEventListener("click", () => void openFeedback("feature"));
  document.getElementById("report-bug")?.addEventListener("click", () => void openFeedback("bug"));
}

/** The site of the active browser tab, if it is one we handle. Reading the
 * tab's URL relies on the activeTab grant that opening the popup gives. */
async function currentSite(): Promise<SiteId | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return undefined;
  let host: string;
  try {
    host = new URL(tab.url).hostname;
  } catch {
    return undefined;
  }
  return SITES.find((s) => s.hosts.includes(host))?.id;
}

async function main(): Promise<void> {
  settings = await loadSettings();
  for (const site of SITES) {
    const tab = el("button", {
      id: `tab-${site.id}`,
      className: "tab",
      role: "tab",
      type: "button",
      textContent: site.label,
    });
    tab.setAttribute("aria-controls", `panel-${site.id}`);
    tab.addEventListener("click", () => selectTab(site.id));
    tabsEl.append(tab);
    panelsEl.append(sitePanel(site));
  }
  render();
  setUpFeedback();

  const stored = (await chrome.storage.local.get(LAST_TAB_KEY))[LAST_TAB_KEY] as
    | SiteId
    | undefined;
  const fallback = SITES.some((s) => s.id === stored) ? stored : SITES[0].id;
  selectTab((await currentSite()) ?? fallback ?? "youtube");

  // Keep in step if settings change elsewhere, e.g. in a second window.
  chrome.storage.onChanged.addListener(async (_changes, area) => {
    if (area !== "sync") return;
    settings = await loadSettings();
    render();
  });
}

void main();
