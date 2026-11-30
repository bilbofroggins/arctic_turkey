// The settings schema. The popup builds its UI from SITES, and the content
// scripts turn the stored values into "active" flags.
//
// Parent/child semantics: turning a parent on hides everything the parent
// covers, so all of its children count as active too. With the parent off,
// each child can be switched on its own. A child's stored value is kept while
// the parent covers it, so switching the parent off restores your granular
// choices.

export type SiteId = "youtube" | "instagram";

export interface ToggleDef {
  id: string;
  label: string;
  hint?: string;
  children?: ToggleDef[];
}

export interface SiteDef {
  id: SiteId;
  label: string;
  hosts: string[];
  /** What the time tracker counts for this site: the domain and all of its
   * subdomains. */
  domain: string;
  toggles: ToggleDef[];
}

export const SITES: SiteDef[] = [
  {
    id: "youtube",
    label: "YouTube",
    hosts: ["www.youtube.com", "youtube.com", "m.youtube.com"],
    domain: "youtube.com",
    toggles: [
      { id: "homeFeed", label: "Hide home feed" },
      {
        id: "limitScroll",
        label: "Limit home feed scrolling",
        hint: "Stops after the first batch of videos. Load more adds one batch at a time.",
      },
      {
        id: "sidebar",
        label: "Hide video sidebar",
        children: [
          { id: "sidebarRecommended", label: "Recommended videos" },
          { id: "sidebarLiveChat", label: "Live chat" },
          { id: "sidebarPlaylist", label: "Playlist" },
        ],
      },
      {
        id: "endScreenFeed",
        label: "Hide end screen feed",
        hint: "The wall of suggested videos shown when a video ends",
      },
      {
        id: "endScreenCards",
        label: "Hide end screen cards",
        hint: "Video and channel tiles in the last seconds of a video",
      },
      { id: "shorts", label: "Hide Shorts" },
      { id: "playables", label: "Hide Playables", hint: "YouTube's built-in games" },
      { id: "comments", label: "Hide comments" },
      { id: "mixes", label: "Hide mixes" },
      {
        id: "ads",
        label: "Hide ads and promotions",
        hint: "On the page only. Ads that play inside a video aren't affected.",
        children: [
          {
            id: "promotions",
            label: "YouTube's own promotions",
            // Drop "Untested so far" once a "YouTube featured" offer has been
            // seen being hidden on the live site.
            hint: "Offers marked \"YouTube featured\" and Premium pop-ups. Untested so far.",
          },
          {
            id: "sponsored",
            label: "Sponsored ads",
            hint: "The banner on top of Home and ad cards in feeds, search and the sidebar",
          },
        ],
      },
      {
        id: "videoInfo",
        label: "Hide video info",
        hint: "Title, channel, buttons and description under the player",
        children: [
          { id: "videoInfoActions", label: "Like / share / save buttons" },
          { id: "videoInfoDescription", label: "Description" },
        ],
      },
      {
        id: "topBar",
        label: "Hide top bar",
        children: [{ id: "notifications", label: "Notifications bell" }],
      },
      {
        id: "leftNav",
        label: "Hide left navigation",
        children: [
          { id: "navHome", label: "Home link" },
          { id: "navSubscriptions", label: "Subscriptions" },
          { id: "navYou", label: "You" },
          { id: "navExplore", label: "Explore" },
          { id: "navMore", label: "More from YouTube" },
          { id: "navSettings", label: "Settings & help" },
          { id: "navFooter", label: "Footer links" },
        ],
      },
      { id: "autoplay", label: "Disable autoplay" },
      {
        id: "annotations",
        label: "Disable annotations",
        hint: "Info cards, the channel watermark and the player's Annotations setting",
      },
      {
        id: "greyscale",
        label: "Greyscale videos and thumbnails",
        hint: "The whole player, including end screens and previews",
      },
    ],
  },
  {
    id: "instagram",
    label: "Instagram",
    hosts: ["www.instagram.com", "instagram.com"],
    domain: "instagram.com",
    toggles: [
      {
        id: "homeFeed",
        label: "Hide home feed",
        hint: "Every post on the home page. Stories stay.",
        children: [
          {
            id: "suggestedPosts",
            label: "Posts from accounts you don't follow",
            hint: "Shows your Following feed, with your stories on top",
          },
          // Untested: no ads or suggestion carousels have shown up in the
          // test account's feed yet. Drop the hints once they are verified.
          {
            id: "sponsoredPosts",
            label: "Sponsored posts",
            hint: "Untested so far",
          },
          {
            id: "feedSuggestions",
            label: "Suggested accounts / reels in the feed",
            hint: "Untested so far",
          },
        ],
      },
      { id: "sidebarSuggestions", label: "Hide 'Suggested for you' sidebar" },
      { id: "reels", label: "Hide Reels", hint: "The nav link and the Reels tab" },
      {
        id: "explore",
        label: "Hide Explore",
        hint: "The nav link and the Explore grid",
      },
    ],
  },
];

export interface SiteSettings {
  enabled: boolean;
  toggles: Record<string, boolean>;
}

export type Settings = Record<SiteId, SiteSettings>;

export const STORAGE_KEY = "settings";

export function siteDef(id: SiteId): SiteDef {
  const def = SITES.find((s) => s.id === id);
  if (!def) throw new Error(`unknown site ${id}`);
  return def;
}

/** Visits every toggle, parents before children. */
export function walk(
  toggles: ToggleDef[],
  fn: (t: ToggleDef, parent: ToggleDef | undefined) => void,
  parent?: ToggleDef,
): void {
  for (const t of toggles) {
    fn(t, parent);
    if (t.children) walk(t.children, fn, t);
  }
}

export function defaultSettings(): Settings {
  const out = {} as Settings;
  for (const site of SITES) {
    const toggles: Record<string, boolean> = {};
    walk(site.toggles, (t) => (toggles[t.id] = false));
    out[site.id] = { enabled: true, toggles };
  }
  return out;
}

/** Fills in anything missing from stored settings, e.g. toggles added in a
 * newer version, and drops ids that no longer exist. */
export function normalize(stored: unknown): Settings {
  const out = defaultSettings();
  if (!stored || typeof stored !== "object") return out;
  const s = stored as Partial<Record<SiteId, Partial<SiteSettings>>>;
  for (const site of SITES) {
    const src = s[site.id];
    if (!src) continue;
    if (typeof src.enabled === "boolean") out[site.id].enabled = src.enabled;
    for (const id of Object.keys(out[site.id].toggles)) {
      const v = src.toggles?.[id];
      if (typeof v === "boolean") out[site.id].toggles[id] = v;
    }
  }
  return out;
}

/** The ids that should currently be applied on a site, after the site switch
 * and parent coverage are taken into account. */
export function activeIds(settings: Settings, site: SiteId): Set<string> {
  const active = new Set<string>();
  const s = settings[site];
  if (!s.enabled) return active;
  walk(siteDef(site).toggles, (t, parent) => {
    if (s.toggles[t.id] || (parent && active.has(parent.id))) active.add(t.id);
  });
  return active;
}

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.sync.get(STORAGE_KEY);
  return normalize(got[STORAGE_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.sync.set({ [STORAGE_KEY]: settings });
}

/** Calls fn with fresh settings now and whenever they change. */
export function watchSettings(fn: (s: Settings) => void): void {
  void loadSettings().then(fn);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && STORAGE_KEY in changes) {
      fn(normalize(changes[STORAGE_KEY].newValue));
    }
  });
}
