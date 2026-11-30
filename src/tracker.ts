// The optional time tracker: its settings, the stored time, and the
// arithmetic shared by the service worker (which counts) and the popup
// (which shows the totals).
//
// Time counts while a tracked site is the active tab of the focused browser
// window. It pauses when the screen is locked, and after IDLE_SECONDS without
// keyboard or mouse input unless that tab is playing sound.
//
// Chrome only shows an extension a tab's URL when the extension has host
// access to that site; access from content_scripts.matches doesn't count. The
// manifest gives host access to the built-in sites. Each domain the user adds
// asks for access to that domain alone (see domainOrigins).
//
// Everything is kept in chrome.storage.local, so it stays on this device.
import { SITES, type SiteId } from "./settings";

export interface TrackerConfig {
  enabled: boolean;
  /** Which built-in sites are tracked. */
  sites: Record<SiteId, boolean>;
  /** Domains the user added, as returned by parseDomain. */
  domains: string[];
}

/** Milliseconds per domain per local day, e.g.
 * { "2026-11-29": { "youtube.com": 61000 } }. */
export type TimeLog = Record<string, Record<string, number>>;

/** The stretch of time the service worker is counting right now. Every write
 * to the log moves `start` up to the time written. */
export interface OpenSpan {
  domain: string;
  start: number;
}

/** chrome.storage.local keys. */
export const TRACKER_KEY = "tracker";
export const TIME_KEY = "trackerTime";
/** chrome.storage.session key for the open span. Session storage is cleared
 * when the browser quits, so a span can't outlive the browser. */
export const SPAN_KEY = "trackerSpan";

export const IDLE_SECONDS = 120;
/** How often the open span is written to the log. */
export const FLUSH_MINUTES = 1;
/** The most a single write adds. Writes happen every FLUSH_MINUTES, so a
 * longer gap means the computer was asleep or the browser had stalled, and
 * that time is not counted. */
export const MAX_GAP_MS = 3 * 60_000;
export const KEEP_DAYS = 365;

/** Message the popup sends the service worker to empty the log. The worker
 * does it so the reset can't race with a write already under way. */
export const CLEAR_MESSAGE = "tracker:clear";

export function defaultTracker(): TrackerConfig {
  const sites = {} as Record<SiteId, boolean>;
  for (const site of SITES) sites[site.id] = true;
  return { enabled: false, sites, domains: [] };
}

export function normalizeTracker(stored: unknown): TrackerConfig {
  const out = defaultTracker();
  if (!stored || typeof stored !== "object") return out;
  const s = stored as Partial<TrackerConfig>;
  if (typeof s.enabled === "boolean") out.enabled = s.enabled;
  for (const site of SITES) {
    const v = s.sites?.[site.id];
    if (typeof v === "boolean") out.sites[site.id] = v;
  }
  if (Array.isArray(s.domains)) {
    const domains = s.domains
      .map((d) => (typeof d === "string" ? parseDomain(d) : undefined))
      .filter((d): d is string => d !== undefined && !builtInDomain(d));
    out.domains = [...new Set(domains)];
  }
  return out;
}

export async function loadTracker(): Promise<TrackerConfig> {
  const got = await chrome.storage.local.get(TRACKER_KEY);
  return normalizeTracker(got[TRACKER_KEY]);
}

export async function saveTracker(config: TrackerConfig): Promise<void> {
  await chrome.storage.local.set({ [TRACKER_KEY]: config });
}

export async function loadLog(): Promise<TimeLog> {
  const got = await chrome.storage.local.get(TIME_KEY);
  const log = got[TIME_KEY];
  return log && typeof log === "object" ? (log as TimeLog) : {};
}

export async function loadSpan(): Promise<OpenSpan | undefined> {
  const got = await chrome.storage.session.get(SPAN_KEY);
  const span = got[SPAN_KEY] as OpenSpan | null | undefined;
  return span ?? undefined;
}

/** Every domain being tracked: the built-in sites that are switched on, then
 * the user's own. */
export function trackedDomains(config: TrackerConfig): string[] {
  return [...SITES.filter((s) => config.sites[s.id]).map((s) => s.domain), ...config.domains];
}

function builtInDomain(domain: string): boolean {
  return SITES.some((s) => s.domain === domain);
}

/** "YouTube" for a built-in site's domain, the domain itself otherwise. */
export function domainLabel(domain: string): string {
  return SITES.find((s) => s.domain === domain)?.label ?? domain;
}

/** Turns what the user typed into a domain to track, or undefined if it isn't
 * one. Accepts a bare domain or a whole URL. A leading "www." or "*." is
 * dropped, since subdomains are counted anyway.
 *   "https://www.reddit.com/r/x" -> "reddit.com"
 *   "old.reddit.com"            -> "old.reddit.com" */
export function parseDomain(input: string): string | undefined {
  let s = input.trim().toLowerCase().replace(/^\*\./, "");
  if (!s) return undefined;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = `https://${s}`;
  let host: string;
  try {
    const url = new URL(s);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    host = url.hostname;
  } catch {
    return undefined;
  }
  host = host.replace(/\.$/, "").replace(/^www\./, "");
  // At least two labels, and not an IP address.
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/.test(host)) return undefined;
  if (/^[\d.]+$/.test(host)) return undefined;
  return host;
}

/** The host permission a domain needs. "*." also matches the bare domain. */
export function domainOrigins(domain: string): string[] {
  return [`*://*.${domain}/*`];
}

/** The http(s) hostname of a URL. */
export function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.hostname : undefined;
  } catch {
    return undefined;
  }
}

/** The tracked domain a host belongs to. When several match, e.g.
 * "youtube.com" and "music.youtube.com", the most specific one wins. */
export function matchDomain(host: string | undefined, domains: string[]): string | undefined {
  if (!host) return undefined;
  let best: string | undefined;
  for (const d of domains) {
    if ((host === d || host.endsWith(`.${d}`)) && d.length > (best?.length ?? 0)) best = d;
  }
  return best;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** The local date of a timestamp, "2026-11-29". */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight at the start of a day key. */
export function dayStart(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** The keys of the last n days, oldest first, ending with today. */
export function lastDays(now: number, n: number): string[] {
  const today = new Date(now);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i).getTime()));
  }
  return out;
}

/** Adds the time from start to end to a domain, split at local midnight so
 * each day gets its own share. */
export function addSpan(log: TimeLog, domain: string, start: number, end: number): void {
  let t = start;
  while (t < end) {
    const d = new Date(t);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const stop = Math.min(end, midnight);
    const key = dayKey(t);
    log[key] ??= {};
    const day = log[key];
    day[domain] = (day[domain] ?? 0) + (stop - t);
    t = stop;
  }
}

/** Where an open span should be cut off if it were written now. */
export function spanEnd(span: OpenSpan, now: number): number {
  return Math.max(span.start, Math.min(now, span.start + MAX_GAP_MS));
}

/** Drops days older than KEEP_DAYS. */
export function pruneLog(log: TimeLog, now: number): void {
  const oldest = lastDays(now, KEEP_DAYS)[0];
  for (const key of Object.keys(log)) if (key < oldest) delete log[key];
}

/** The log with the open span added, for showing live totals. */
export function withSpan(log: TimeLog, span: OpenSpan | undefined, now: number): TimeLog {
  if (!span) return log;
  const copy: TimeLog = {};
  for (const [day, domains] of Object.entries(log)) copy[day] = { ...domains };
  addSpan(copy, span.domain, span.start, spanEnd(span, now));
  return copy;
}

export interface Summary {
  total: number;
  /** Domains with any time, most time first. */
  byDomain: [domain: string, ms: number][];
  /** The total for each of the days asked for, in the same order. */
  byDay: number[];
}

export function summarize(log: TimeLog, days: string[]): Summary {
  const perDomain = new Map<string, number>();
  const byDay = days.map((day) => {
    let sum = 0;
    for (const [domain, ms] of Object.entries(log[day] ?? {})) {
      perDomain.set(domain, (perDomain.get(domain) ?? 0) + ms);
      sum += ms;
    }
    return sum;
  });
  const byDomain = [...perDomain].filter(([, ms]) => ms > 0).sort((a, b) => b[1] - a[1]);
  return { total: byDay.reduce((a, b) => a + b, 0), byDomain, byDay };
}

/** The number of days to average a period over: the whole period, or fewer
 * if the log starts partway through it. */
export function daysCounted(log: TimeLog, days: string[]): number {
  const first = Object.keys(log)
    .filter((k) => Object.values(log[k]).some((ms) => ms > 0))
    .sort()[0];
  if (!first) return days.length;
  const i = days.findIndex((d) => d >= first);
  return i === -1 ? days.length : days.length - i;
}

/** "45s", "12m", "1h 05m". */
export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}
