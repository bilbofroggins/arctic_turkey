// Tracker tab: the tracker switch, the time for a period, and the list of
// tracked sites. The service worker does the counting (src/background/
// tracker.ts); this tab only reads the log and the open span, and edits the
// tracker settings.
import { SITES } from "../settings";
import {
  CLEAR_MESSAGE,
  SPAN_KEY,
  TIME_KEY,
  TRACKER_KEY,
  dayStart,
  daysCounted,
  domainLabel,
  domainOrigins,
  formatDuration,
  lastDays,
  loadLog,
  loadSpan,
  loadTracker,
  normalizeTracker,
  parseDomain,
  saveTracker,
  summarize,
  withSpan,
  type OpenSpan,
  type TimeLog,
  type TrackerConfig,
} from "../tracker";
import { byId, el, switchInput } from "./dom";

type Period = "today" | "week" | "month";

const PERIODS: { id: Period; label: string; days: number }[] = [
  { id: "today", label: "Today", days: 1 },
  { id: "week", label: "7 days", days: 7 },
  { id: "month", label: "30 days", days: 30 },
];

const PERIOD_KEY = "popupTrackerPeriod";

let config: TrackerConfig;
let log: TimeLog = {};
let span: OpenSpan | undefined;
let period: Period = "today";
/** Whether the extension has host access to each of the user's domains. */
const access = new Map<string, boolean>();

function hasData(): boolean {
  return Object.values(log).some((day) => Object.values(day).some((ms) => ms > 0)) || span !== undefined;
}

// ---- Totals -------------------------------------------------------------

function dayLabel(key: string, index: number, count: number): string {
  const date = dayStart(key);
  if (count <= 7) return date.toLocaleDateString(undefined, { weekday: "narrow" });
  // Every 7th day, counting back from today.
  return (count - 1 - index) % 7 === 0 ? String(date.getDate()) : "";
}

function renderChart(days: string[], byDay: number[]): void {
  const chart = byId("tracker-chart");
  chart.hidden = days.length === 1;
  if (chart.hidden) return;
  const max = Math.max(...byDay);
  const described: string[] = [];
  chart.replaceChildren(
    ...days.map((key, i) => {
      const ms = byDay[i];
      const name = dayStart(key).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      described.push(`${name}: ${formatDuration(ms)}`);
      const fill = el("span", { className: "day-fill" });
      // Anything above zero gets at least a sliver, so short days show up.
      fill.style.height = ms > 0 ? `max(2px, ${(ms / max) * 100}%)` : "0";
      return el(
        "div",
        { className: "day", title: `${name}: ${formatDuration(ms)}` },
        el("span", { className: "day-bar" }, fill),
        el("span", { className: "day-label" }, dayLabel(key, i, days.length)),
      );
    }),
  );
  chart.ariaLabel = `Time per day. ${described.join(", ")}`;
}

function renderStats(): void {
  const stats = byId("tracker-stats");
  stats.hidden = !config.enabled && !hasData();
  byId("clear-history").hidden = !hasData();
  if (stats.hidden) return;

  const now = Date.now();
  const days = lastDays(now, PERIODS.find((p) => p.id === period)?.days ?? 1);
  const live = withSpan(log, span, now);
  const summary = summarize(live, days);

  for (const p of PERIODS) byId(`period-${p.id}`).ariaPressed = String(p.id === period);
  byId("tracker-total").textContent = formatDuration(summary.total);
  byId("tracker-average").textContent =
    days.length > 1 ? ` · ${formatDuration(summary.total / daysCounted(live, days))}/day` : "";
  renderChart(days, summary.byDay);

  byId("tracker-empty").hidden = summary.byDomain.length > 0;
  byId("tracker-usage").replaceChildren(
    ...summary.byDomain.map(([domain, ms]) => {
      const label = domainLabel(domain);
      const fill = el("span", { className: "usage-fill" });
      fill.style.width = `${(ms / summary.total) * 100}%`;
      const row = el(
        "li",
        { className: "usage-row" },
        el("span", { className: "usage-name", title: label }, label),
        el("span", { className: "usage-bar" }, fill),
        el("span", { className: "usage-time" }, formatDuration(ms)),
      );
      row.dataset.domain = domain;
      if (span?.domain === domain) {
        row.classList.add("live");
        row.title = "Counting now";
      }
      return row;
    }),
  );
}

// ---- Tracked sites ------------------------------------------------------

function showError(message: string): void {
  const error = byId("domain-error");
  error.textContent = message;
  error.hidden = !message;
}

async function refreshAccess(): Promise<void> {
  access.clear();
  for (const domain of config.domains) {
    access.set(domain, await chrome.permissions.contains({ origins: domainOrigins(domain) }));
  }
}

/** Asks Chrome for access to a domain. Chrome shows its own prompt, and the
 * popup can close while that's open. That's fine: the domain is saved before
 * asking, and the service worker hears about the grant itself. */
async function requestAccess(domain: string): Promise<void> {
  try {
    await chrome.permissions.request({ origins: domainOrigins(domain) });
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
  await refreshAccess();
  renderSites();
}

function builtInRow(site: (typeof SITES)[number]): HTMLElement {
  const id = `track-${site.id}`;
  const input = switchInput(id, `Track ${site.label}`);
  input.checked = config.sites[site.id];
  input.addEventListener("change", () => {
    config.sites[site.id] = input.checked;
    void saveTracker(config);
  });
  return el(
    "li",
    { className: "row" },
    el(
      "label",
      { htmlFor: id, className: "label" },
      site.label,
      el("span", { className: "hint" }, site.domain),
    ),
    input,
  );
}

function customRow(domain: string): HTMLElement {
  const label = el("span", { className: "label" }, domain);
  const row = el("li", { className: "row custom" }, label);
  row.dataset.domain = domain;
  if (access.get(domain) === false) {
    label.append(el("span", { className: "hint warn" }, "No access yet, so it isn't counted"));
    const allow = el("button", { type: "button", className: "small" }, "Allow");
    allow.ariaLabel = `Allow access to ${domain}`;
    allow.addEventListener("click", () => void requestAccess(domain));
    row.append(allow);
  }
  const remove = el("button", { type: "button", className: "remove" }, "✕");
  remove.ariaLabel = `Stop tracking ${domain}`;
  remove.title = "Stop tracking";
  remove.addEventListener("click", () => {
    config.domains = config.domains.filter((d) => d !== domain);
    void saveTracker(config);
    // Give the access back too. The time already counted stays in the log.
    void chrome.permissions.remove({ origins: domainOrigins(domain) }).catch(() => {});
    renderSites();
  });
  row.append(remove);
  return row;
}

function renderSites(): void {
  byId("tracker-sites").hidden = !config.enabled;
  byId("tracked-sites").replaceChildren(
    ...SITES.map(builtInRow),
    ...config.domains.map(customRow),
  );
}

function addDomain(event: SubmitEvent): void {
  event.preventDefault();
  const input = byId<HTMLInputElement>("domain-input");
  const domain = parseDomain(input.value);
  if (!domain) {
    showError("That doesn't look like a domain. Try something like reddit.com.");
    return;
  }
  const site = SITES.find((s) => s.domain === domain);
  if (site) {
    showError(`${site.label} is already in the list. Use its switch above.`);
    return;
  }
  if (config.domains.includes(domain)) {
    showError(`${domain} is already in the list.`);
    return;
  }
  showError("");
  input.value = "";
  config.domains.push(domain);
  access.set(domain, false);
  // Both calls start before anything is awaited: Chrome only allows the
  // access request while the click or Enter press is being handled.
  void saveTracker(config);
  renderSites();
  void requestAccess(domain);
}

// ---- Setup --------------------------------------------------------------

function render(): void {
  byId<HTMLInputElement>("tracker-enabled").checked = config.enabled;
  renderStats();
  renderSites();
}

function build(root: HTMLElement): void {
  const enabled = switchInput("tracker-enabled", "Track time");
  enabled.addEventListener("change", () => {
    config.enabled = enabled.checked;
    void saveTracker(config);
    render();
  });

  const periods = el("div", { className: "seg", role: "group", ariaLabel: "Period" });
  for (const p of PERIODS) {
    const button = el("button", { type: "button", id: `period-${p.id}` }, p.label);
    button.addEventListener("click", () => {
      period = p.id;
      void chrome.storage.local.set({ [PERIOD_KEY]: period });
      renderStats();
    });
    periods.append(button);
  }

  const form = el(
    "form",
    { id: "add-domain", className: "add" },
    el("input", {
      type: "text",
      id: "domain-input",
      placeholder: "Add a site, e.g. reddit.com",
      ariaLabel: "Site to track",
      autocomplete: "off",
      spellcheck: false,
    }),
    el("button", { type: "submit", className: "small" }, "Add"),
  );
  form.addEventListener("submit", addDomain);

  const clear = el("button", { type: "button", className: "link", id: "clear-history" }, "Clear history");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const disarm = (): void => {
    clearTimeout(timer);
    timer = undefined;
    clear.textContent = "Clear history";
    clear.classList.remove("danger");
  };
  clear.addEventListener("click", () => {
    if (!timer) {
      clear.textContent = "Click again to delete all tracked time";
      clear.classList.add("danger");
      timer = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    void chrome.runtime.sendMessage({ type: CLEAR_MESSAGE });
  });

  root.append(
    el(
      "div",
      { className: "row master" },
      el(
        "label",
        { htmlFor: "tracker-enabled", className: "label" },
        "Track time",
        el(
          "span",
          { className: "hint" },
          "Counts while a tracked site is the active tab and you're using the browser. Stays on this device.",
        ),
      ),
      enabled,
    ),
    el(
      "div",
      { id: "tracker-stats", className: "stats" },
      periods,
      el(
        "p",
        { className: "total" },
        el("strong", { id: "tracker-total" }),
        el("span", { className: "muted" }, " total"),
        el("span", { className: "muted", id: "tracker-average" }),
      ),
      el("div", { id: "tracker-chart", className: "chart", role: "img" }),
      el("ul", { id: "tracker-usage", className: "usage" }),
      el("p", { id: "tracker-empty", className: "empty" }, "No time recorded for this period."),
    ),
    el(
      "div",
      { id: "tracker-sites", className: "sites" },
      el("h2", { className: "section-title" }, "Tracked sites"),
      el("ul", { id: "tracked-sites", className: "tracked" }),
      form,
      el("p", { id: "domain-error", className: "error", role: "alert", hidden: true }),
    ),
    el("div", { className: "actions" }, clear),
  );
}

export async function initTracker(root: HTMLElement): Promise<void> {
  [config, log, span] = await Promise.all([loadTracker(), loadLog(), loadSpan()]);
  const stored = (await chrome.storage.local.get(PERIOD_KEY))[PERIOD_KEY];
  if (PERIODS.some((p) => p.id === stored)) period = stored as Period;
  await refreshAccess();
  build(root);
  render();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && TRACKER_KEY in changes) {
      config = normalizeTracker(changes[TRACKER_KEY].newValue);
      void refreshAccess().then(render);
    }
    if (area === "local" && TIME_KEY in changes) {
      log = (changes[TIME_KEY].newValue as TimeLog | undefined) ?? {};
      renderStats();
    }
    if (area === "session" && SPAN_KEY in changes) {
      span = (changes[SPAN_KEY].newValue as OpenSpan | null | undefined) ?? undefined;
      renderStats();
    }
  });
  const onAccessChange = (): void => void refreshAccess().then(renderSites);
  chrome.permissions.onAdded.addListener(onAccessChange);
  chrome.permissions.onRemoved.addListener(onAccessChange);

  // The open span grows while the popup is showing.
  setInterval(() => {
    if (span) renderStats();
  }, 1000);
}
