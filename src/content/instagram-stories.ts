// A stories row for Instagram's Following feed, which has no stories tray of
// its own. It reads the endpoint Instagram's own tray uses and opens each
// story in Instagram's story viewer.
import { isPlainClick, openStories } from "./instagram-nav";

const TRAY_URL = "/api/v1/feed/reels_tray/";
// Instagram's public web app id. Its API rejects requests without it.
const APP_ID = "936619743392459";
const ROW_ID = "ct-stories";
// The row refetches when you come back to the feed from another page, so the
// rings of stories you've just watched turn grey. While you stay on the feed,
// it refetches at most this often.
const REFRESH_MS = 5 * 60 * 1000;

interface Story {
  /** The reel's id, which is its owner's user id. */
  id: string;
  username: string;
  picture: string;
  unseen: boolean;
  muted: boolean;
}

interface TrayItem {
  id?: number | string;
  user?: { username?: string; profile_pic_url?: string };
  seen?: number;
  latest_reel_media?: number;
  muted?: boolean;
}

let stories: Story[] = [];
let fetchedAt = 0;
let loading = false;

function parseTray(body: unknown): Story[] {
  const tray = (body as { tray?: TrayItem[] } | null)?.tray;
  if (!Array.isArray(tray)) return [];
  const out: Story[] = [];
  for (const item of tray) {
    const id = String(item.id ?? "");
    const username = item.user?.username;
    const picture = item.user?.profile_pic_url;
    if (!/^\d+$/.test(id) || !username || !picture) continue;
    // The username goes into a /stories/<username>/ link and the picture into
    // an <img>. Instagram usernames are only letters, digits, . and _, so
    // skip anything else rather than build a link to some other path.
    if (!/^[A-Za-z0-9._]+$/.test(username) || !picture.startsWith("https://")) continue;
    // seen is the time of the newest story you've watched, 0 if none.
    out.push({
      id,
      username,
      picture,
      unseen: (item.latest_reel_media ?? 0) > (item.seen ?? 0),
      muted: item.muted === true,
    });
  }
  return out;
}

/** The reels the viewer goes through when you open this story, by the rule
 * Instagram's own tray uses: a muted account's story plays on its own.
 * Otherwise an unseen story plays with every unseen one in the row, and a
 * seen story with every story in the row. Muted accounts are skipped. */
function queueFor(story: Story): string[] {
  if (story.muted) return [story.id];
  return stories.filter((s) => !s.muted && (s.unseen || !story.unseen)).map((s) => s.id);
}

/** Refetches the tray if the last fetch is old enough. onUpdate runs when new
 * data arrives. */
export function refreshStories(onUpdate: () => void): void {
  if (loading || Date.now() - fetchedAt < REFRESH_MS) return;
  loading = true;
  fetch(TRAY_URL, { headers: { "X-IG-App-ID": APP_ID }, credentials: "include" })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((body) => {
      stories = parseTray(body);
      onUpdate();
    })
    .catch((err: unknown) => console.warn("[Arctic Turkey] couldn't load stories:", err))
    .finally(() => {
      fetchedAt = Date.now();
      loading = false;
    });
}

function buildRow(): HTMLElement {
  const row = document.createElement("div");
  row.id = ROW_ID;
  row.setAttribute("role", "list");
  row.setAttribute("aria-label", "Stories");
  for (const story of stories) {
    const link = document.createElement("a");
    link.className = "ct-story";
    link.href = `/stories/${story.username}/`;
    link.setAttribute("role", "listitem");
    link.setAttribute("aria-label", `Story by ${story.username}${story.unseen ? ", not seen" : ""}`);
    if (story.unseen) link.dataset.unseen = "";

    const ring = document.createElement("span");
    ring.className = "ct-story-ring";
    const img = document.createElement("img");
    img.src = story.picture;
    img.alt = "";
    img.referrerPolicy = "origin";
    ring.append(img);

    const name = document.createElement("span");
    name.className = "ct-story-name";
    name.textContent = story.username;

    link.append(ring, name);
    row.append(link);
  }
  row.addEventListener("click", (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>("a.ct-story");
    if (!link || !isPlainClick(e)) return;
    const story = stories.find((s) => link.pathname === `/stories/${s.username}/`);
    if (!story) return;
    e.preventDefault();
    openStories({ username: story.username, reelIds: queueFor(story) });
  });
  return row;
}

/** The element the row goes just before. In the wide layout that's the block
 * holding the feed's "Following" title (its Back link points at the For you
 * feed). In the narrow layout the title is in a bar above `main`, so the row
 * goes above the posts instead: the wrapper two levels up from a post, which
 * stays put while the posts in it are swapped as you scroll. */
function rowAnchor(): Element | null {
  const back = document.querySelector('main a[href="/?variant=home"]');
  if (back) {
    let header: Element = back;
    while (header.parentElement && header.parentElement.childElementCount < 2) {
      header = header.parentElement;
    }
    return header.parentElement && header.parentElement.tagName !== "MAIN" ? header : null;
  }
  const posts = document.querySelector("main article")?.parentElement?.parentElement;
  return posts && posts.tagName !== "MAIN" ? posts : null;
}

let rendered = "";

/** Puts the row above the feed, or updates it. Safe to call on every DOM
 * change: it does nothing when the row is already in place and current. */
export function showStories(): void {
  const anchor = rowAnchor();
  let row = document.getElementById(ROW_ID);
  if (!anchor || stories.length === 0) {
    row?.remove();
    return;
  }
  const key = JSON.stringify(stories);
  if (row && key !== rendered) {
    row.remove();
    row = null;
  }
  if (!row) {
    row = buildRow();
    rendered = key;
  }
  if (row.nextElementSibling !== anchor) anchor.before(row);
}

/** Takes the row away, for when you leave the feed. The next visit refetches. */
export function removeStories(): void {
  document.getElementById(ROW_ID)?.remove();
  if (!loading) fetchedAt = 0;
}
