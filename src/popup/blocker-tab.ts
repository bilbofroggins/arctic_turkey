// Blocker tab: a list of the sites, one row each with its site switch, and a
// page of toggles for each site. The list grows downwards as sites are added.
import {
  SITES,
  saveSettings,
  type Settings,
  type SiteDef,
  type SiteId,
  type ToggleDef,
} from "../settings";
import { byId, el, switchInput } from "./dom";

/** The list, or one site's page. */
export type BlockerView = "list" | SiteId;

const LAST_VIEW_KEY = "popupBlockerView";

let settings: Settings;
let view: BlockerView = "list";

export function blockerSettings(): Settings {
  return settings;
}

/** The site whose page is showing, if any. */
export function blockerSite(): SiteId | undefined {
  return view === "list" ? undefined : view;
}

function save(): void {
  void saveSettings(settings);
  renderBlocker();
}

/** Builds a toggle row and, below it, the rows for its children. */
function toggleRow(site: SiteId, t: ToggleDef): HTMLElement {
  const inputId = `${site}-${t.id}`;
  const input = switchInput(inputId, t.label);
  input.dataset.site = site;
  input.dataset.toggle = t.id;
  input.addEventListener("change", () => {
    settings[site].toggles[t.id] = input.checked;
    save();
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

function sitePage(site: SiteDef): HTMLElement {
  const masterId = `${site.id}-enabled`;
  const master = switchInput(masterId, `${site.label} enabled`);
  master.dataset.site = site.id;
  master.dataset.master = "";
  master.addEventListener("change", () => {
    settings[site.id].enabled = master.checked;
    save();
  });

  const back = el(
    "button",
    { type: "button", className: "back", id: `back-${site.id}` },
    el("span", { ariaHidden: "true" }, "‹ "),
    "All sites",
  );
  back.addEventListener("click", () => {
    showView("list");
    byId(`open-${site.id}`).focus();
  });

  const list = el("ul", { className: "toggles" });
  for (const t of site.toggles) list.append(toggleRow(site.id, t));

  return el(
    "section",
    { id: `panel-${site.id}`, className: "panel site-page", hidden: true },
    back,
    el(
      "div",
      { className: "row master" },
      el("label", { htmlFor: masterId, className: "label" }, `${site.label} enabled`),
      master,
    ),
    list,
  );
}

function siteListRow(site: SiteDef): HTMLElement {
  const open = el(
    "button",
    { type: "button", className: "site-open", id: `open-${site.id}` },
    el("span", { className: "site-name" }, site.label),
    el("span", { className: "site-summary", id: `summary-${site.id}` }),
    el("span", { className: "chevron", ariaHidden: "true" }, "›"),
  );
  open.addEventListener("click", () => {
    showView(site.id);
    byId(`back-${site.id}`).focus();
  });

  // A second switch for the same setting as the page's "YouTube enabled", so
  // a site can be paused without opening it.
  const toggle = switchInput(`${site.id}-enabled-list`, site.label);
  toggle.addEventListener("change", () => {
    settings[site.id].enabled = toggle.checked;
    save();
  });
  return el("li", { className: "site-row" }, open, toggle);
}

/** How many switches the user has turned on for a site, not counting the
 * children a parent covers. */
function countOn(site: SiteDef): number {
  const s = settings[site.id];
  let n = 0;
  const visit = (toggles: ToggleDef[], covered: boolean): void => {
    for (const t of toggles) {
      if (s.toggles[t.id] && !covered) n++;
      if (t.children) visit(t.children, covered || s.toggles[t.id]);
    }
  };
  visit(site.toggles, false);
  return n;
}

/** Syncs every switch with the settings. A child whose parent is on shows as
 * on and is disabled, since the parent already hides it. */
export function renderBlocker(): void {
  for (const site of SITES) {
    const s = settings[site.id];
    byId<HTMLInputElement>(`${site.id}-enabled`).checked = s.enabled;
    byId<HTMLInputElement>(`${site.id}-enabled-list`).checked = s.enabled;
    byId(`summary-${site.id}`).textContent = s.enabled ? `${countOn(site)} on` : "Off";
    byId(`panel-${site.id}`).classList.toggle("off", !s.enabled);

    const visit = (toggles: ToggleDef[], coveredByParent: boolean): void => {
      for (const t of toggles) {
        const input = byId<HTMLInputElement>(`${site.id}-${t.id}`);
        input.checked = coveredByParent || s.toggles[t.id];
        input.disabled = !s.enabled || coveredByParent;
        input.closest(".item")?.classList.toggle("covered", coveredByParent);
        if (t.children) visit(t.children, coveredByParent || s.toggles[t.id]);
      }
    };
    visit(site.toggles, false);
  }
}

export function showView(next: BlockerView): void {
  view = next;
  byId("site-list").hidden = next !== "list";
  for (const site of SITES) byId(`panel-${site.id}`).hidden = site.id !== next;
  window.scrollTo(0, 0);
  void chrome.storage.local.set({ [LAST_VIEW_KEY]: next });
}

/** The site of the active browser tab, if it is one we handle. Chrome only
 * shows the tab's URL for sites in host_permissions (www.youtube.com and
 * www.instagram.com), which is where the content scripts run anyway, so no
 * activeTab permission is needed. */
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

export function setBlockerSettings(next: Settings): void {
  settings = next;
  renderBlocker();
}

/** Builds the tab and opens the page for the site in the active browser tab,
 * or else whatever was showing last time. */
export async function initBlocker(root: HTMLElement, initial: Settings): Promise<void> {
  settings = initial;
  const list = el("ul", { id: "site-list", className: "site-list" });
  for (const site of SITES) list.append(siteListRow(site));
  root.append(list);
  for (const site of SITES) root.append(sitePage(site));
  renderBlocker();

  const stored = (await chrome.storage.local.get(LAST_VIEW_KEY))[LAST_VIEW_KEY];
  const last: BlockerView = SITES.some((s) => s.id === stored) ? (stored as SiteId) : "list";
  showView((await currentSite()) ?? last);
}
