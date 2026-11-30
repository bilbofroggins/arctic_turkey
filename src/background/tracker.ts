// Counts the time spent on tracked sites. See src/tracker.ts for the rules.
//
// The worker can be shut down between events, so nothing is kept in memory.
// The span being counted lives in chrome.storage.session. Every event that
// could change what the user is looking at runs update(), which closes the
// open span into the log and opens a new one if needed. An alarm writes the
// open span every FLUSH_MINUTES, so at most that much is lost if the browser
// quits or crashes.
import {
  CLEAR_MESSAGE,
  FLUSH_MINUTES,
  IDLE_SECONDS,
  SPAN_KEY,
  TIME_KEY,
  TRACKER_KEY,
  addSpan,
  hostOf,
  loadLog,
  loadSpan,
  loadTracker,
  matchDomain,
  pruneLog,
  spanEnd,
  trackedDomains,
  type OpenSpan,
  type TrackerConfig,
} from "../tracker";

const ALARM = "tracker-flush";

// Updates run one at a time, so two events can't both read the log and then
// overwrite each other's write.
let queue: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task).catch((err) => console.error("Arctic Turkey tracker:", err));
  return queue;
}

/** The tracked domain the user is spending time on right now, if any. */
async function watchedDomain(config: TrackerConfig): Promise<string | undefined> {
  if (!config.enabled) return undefined;
  const domains = trackedDomains(config);
  if (domains.length === 0) return undefined;

  const state = await chrome.idle.queryState(IDLE_SECONDS);
  if (state === "locked") return undefined;

  let win: chrome.windows.Window;
  try {
    win = await chrome.windows.getLastFocused({
      populate: true,
      windowTypes: ["normal", "popup", "app"],
    });
  } catch {
    return undefined; // No windows open.
  }
  if (!win.focused) return undefined;

  // tab.url is only set for sites the extension has host access to, so
  // untracked sites never reach this point with a URL.
  const tab = win.tabs?.find((t) => t.active);
  const domain = matchDomain(hostOf(tab?.url), domains);
  if (!domain) return undefined;
  // No input for a while, but a video or audio still playing counts.
  if (state === "idle" && !tab?.audible) return undefined;
  return domain;
}

/** Writes the open span's time so far into the log. */
async function record(span: OpenSpan, now: number): Promise<void> {
  const end = spanEnd(span, now);
  if (end <= span.start) return;
  const log = await loadLog();
  addSpan(log, span.domain, span.start, end);
  pruneLog(log, now);
  await chrome.storage.local.set({ [TIME_KEY]: log });
}

/** Brings the open span in line with what the user is looking at. With
 * `flush`, an unchanged span is written to the log and restarted too. */
async function update(flush = false): Promise<void> {
  const now = Date.now();
  const domain = await watchedDomain(await loadTracker());
  const span = await loadSpan();
  if (!span && !domain) {
    // Nothing to count. The alarm may outlive its span if storage was
    // cleared under it, so stop it here.
    if (flush) await chrome.alarms.clear(ALARM);
    return;
  }
  if (span && span.domain === domain && !flush) return;

  if (span) await record(span, now);
  const next: OpenSpan | null = domain ? { domain, start: now } : null;
  await chrome.storage.session.set({ [SPAN_KEY]: next });

  if (next) {
    if (!(await chrome.alarms.get(ALARM))) {
      await chrome.alarms.create(ALARM, { periodInMinutes: FLUSH_MINUTES });
    }
  } else {
    await chrome.alarms.clear(ALARM);
  }
}

/** Empties the log. The open span restarts now, so time from before the
 * reset isn't written back afterwards. */
async function clearLog(): Promise<void> {
  await chrome.storage.local.set({ [TIME_KEY]: {} });
  const span = await loadSpan();
  if (span) await chrome.storage.session.set({ [SPAN_KEY]: { ...span, start: Date.now() } });
}

/** Registers the listeners. Call it at the top level of the worker so Chrome
 * wakes the worker for these events. */
export function startTracker(): void {
  chrome.idle.setDetectionInterval(IDLE_SECONDS);
  const poke = (): void => void enqueue(() => update());

  chrome.tabs.onActivated.addListener(poke);
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    if (!tab.active) return;
    if (change.url !== undefined || change.status !== undefined || change.audible !== undefined) {
      poke();
    }
  });
  chrome.windows.onFocusChanged.addListener(poke);
  chrome.idle.onStateChanged.addListener(poke);
  // Access to a domain was granted or taken away.
  chrome.permissions.onAdded.addListener(poke);
  chrome.permissions.onRemoved.addListener(poke);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && TRACKER_KEY in changes) poke();
  });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void enqueue(() => update(true));
  });
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only the extension's own pages (the popup) may clear the log, not the
    // content scripts running inside YouTube and Instagram.
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
    if (message?.type !== CLEAR_MESSAGE) return false;
    void enqueue(clearLog).then(() => sendResponse(true));
    return true; // sendResponse is called asynchronously.
  });

  // The worker starts on install, on browser start and after being shut down
  // for idleness. Pick up whatever is on screen.
  poke();
}
