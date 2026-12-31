// Instagram content script. It finds feed posts, suggestion blocks and nav
// items, tags them with data-ct-* attributes, and instagram.css hides whatever
// is tagged and switched on.
//
// Instagram's class names are generated, so detection uses structure and the
// English UI text. Other UI languages are not handled yet.
import { applySite, frameThrottle, mark } from "./common";
import { isPlainClick, navigate } from "./instagram-nav";
import { refreshStories, removeStories, showStories } from "./instagram-stories";

const FOLLOW_TEXT = new Set(["Follow"]);
const SPONSORED_TEXT = new Set(["Sponsored"]);
const SUGGESTION_HEADING = /^Suggested (for you|reels|posts|threads)$/;
const FOLLOWING_FEED = "/?variant=following";
// Don't redirect again this soon after the last one, in case Instagram ever
// stops honouring the variant and sends us straight back.
const REDIRECT_COOLDOWN_MS = 5000;
// How long an in-app redirect gets to show the Following feed before falling
// back to a reload.
const FALLBACK_CHECK_MS = 6000;

function pageKind(path: string): string {
  if (path === "/") return "home";
  if (path.startsWith("/reels/")) return "reels"; // the tab; single reels are /reel/<id>/
  if (path === "/explore/" || path === "/explore") return "explore";
  return "other";
}

/** Which home feed is showing: "home" (For you), "following" or
 * "favorites". Instagram picks it from ?variant=, and "/" alone is For you. */
function feedVariant(): string {
  return new URLSearchParams(location.search).get("variant") || "home";
}

function setPage(): void {
  const kind = pageKind(location.pathname);
  const html = document.documentElement;
  if (html.dataset.ctPage !== kind) html.dataset.ctPage = kind;
  const feed = kind === "home" ? feedVariant() : "";
  if (html.dataset.ctFeed !== feed) html.dataset.ctFeed = feed;
}

/** Backstop for when the For you feed shows despite the redirect: Instagram
 * puts a Follow button in the header of posts from accounts you don't follow.
 * It leaves it off collab posts, so those get through. Only the first few
 * buttons are checked, since later ones can belong to tagged accounts. */
function isSuggested(article: Element): boolean {
  let checked = 0;
  for (const el of article.querySelectorAll('button, [role="button"]')) {
    const text = el.textContent?.trim();
    if (!text) continue;
    if (FOLLOW_TEXT.has(text)) return true;
    if (++checked >= 3) break;
  }
  return false;
}

/** True if one of the first `limit` text nodes under root, or the element
 * holding it, has text matching test. Checking the holder too catches labels
 * split into one span per letter. Only the start of the element is read,
 * which is where headers and labels are, and it keeps the scan cheap. */
function leadingTextMatches(
  root: Element,
  limit: number,
  test: (text: string) => boolean,
): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let i = 0; i < limit; i++) {
    const node = walker.nextNode();
    if (!node) break;
    const own = node.textContent?.trim();
    if (own && test(own)) return true;
    const holder = node.parentElement?.parentElement;
    if (holder && holder !== root && holder.childElementCount <= 12) {
      const joined = holder.textContent?.trim();
      if (joined && joined.length <= 24 && test(joined)) return true;
    }
  }
  return false;
}

/** Ads carry a "Sponsored" label in the post header. */
function isSponsored(article: Element): boolean {
  return leadingTextMatches(article, 40, (t) => SPONSORED_TEXT.has(t));
}

function hasSuggestionHeading(el: Element): boolean {
  return leadingTextMatches(el, 10, (t) => SUGGESTION_HEADING.test(t));
}

function tagFeed(): void {
  const articles = document.querySelectorAll("main article");
  const lists = new Set<Element>();
  for (const article of articles) {
    mark(article, "data-ct-suggested", isSuggested(article));
    mark(article, "data-ct-sponsored", isSponsored(article));
    if (article.parentElement) lists.add(article.parentElement);
  }
  // Suggestion carousels sit between posts in the same list.
  for (const list of lists) {
    for (const child of list.children) {
      if (child.tagName === "ARTICLE") continue;
      mark(child, "data-ct-feed-suggestion", hasSuggestionHeading(child));
    }
  }
}

/** The right-hand column is: your account, "Suggested for you", then the
 * footer. Start at the "See all" link and climb to the largest block that
 * still doesn't include the footer. */
function sidebarSuggestions(): Element | null {
  const seeAll = document.querySelector('main a[href="/explore/people/"]');
  let block = seeAll;
  while (block?.parentElement && block.parentElement.tagName !== "MAIN") {
    if (block.parentElement.querySelector('a[href^="https://about.instagram.com"]')) {
      if (block === seeAll || block.querySelector("article, #ct-stories")) return null;
      return block;
    }
    block = block.parentElement;
  }
  // Before the footer loads, the outermost block can include the entire feed.
  return null;
}

function tagSidebar(): void {
  const block = sidebarSuggestions();
  for (const old of document.querySelectorAll("[data-ct-sidebar-suggestions]")) {
    if (old !== block) mark(old, "data-ct-sidebar-suggestions", false);
  }
  if (block) mark(block, "data-ct-sidebar-suggestions", true);
}

/** Tags a nav link's list item: the ancestor whose parent holds the whole
 * list of nav links. */
function tagNav(href: string, name: string): void {
  for (const link of document.querySelectorAll(`a[href="${href}"]`)) {
    let item: Element = link;
    for (let depth = 0; depth < 6 && item.parentElement; depth++) {
      if (item.parentElement.childElementCount >= 5) break;
      item = item.parentElement;
    }
    if ((item as HTMLElement).dataset.ctNav !== name) {
      (item as HTMLElement).dataset.ctNav = name;
    }
  }
}

// "Posts from accounts you don't follow" swaps the For you feed for
// Instagram's Following feed, which only has posts from accounts you follow.
// That feed has no stories tray, so instagram-stories.ts adds one.
let followingOnly = false;
let lastRedirect = 0;

/** True once the Following feed has rendered: its title links back to For
 * you. The title is inside `main` in the wide layout and in a bar above it in
 * the narrow one. The For you feed has no such link. */
function followingFeedShowing(): boolean {
  return document.querySelector('a[href="/?variant=home"]') !== null;
}

/** Leaves the For you feed for the Following feed. Favorites is left alone,
 * since it only has accounts you follow too. */
function redirectToFollowing(): void {
  if (!followingOnly || pageKind(location.pathname) !== "home" || feedVariant() !== "home") return;
  if (Date.now() - lastRedirect < REDIRECT_COOLDOWN_MS) return;
  lastRedirect = Date.now();
  // Before the app has started, its router isn't listening yet and it renders
  // the feed the server picked for "/". Reload instead; it's early enough that
  // little is lost.
  if (!document.querySelector("main")) {
    location.replace(FOLLOWING_FEED);
    return;
  }
  navigate(FOLLOWING_FEED, { replace: true });
  // If the router missed it, a feed shows with no Following title. Reload.
  setTimeout(() => {
    const stuck =
      location.pathname + location.search === FOLLOWING_FEED &&
      document.querySelector("main article") !== null &&
      !followingFeedShowing();
    if (stuck) location.replace(FOLLOWING_FEED);
  }, FALLBACK_CHECK_MS);
}

function updateStories(): void {
  const html = document.documentElement;
  if (followingOnly && html.dataset.ctPage === "home" && html.dataset.ctFeed === "following") {
    refreshStories(scan);
    showStories();
  } else {
    removeStories();
  }
}

const scan = frameThrottle(() => {
  setPage();
  redirectToFollowing();
  if (document.documentElement.dataset.ctPage === "home") tagFeed();
  updateStories();
  tagSidebar();
  tagNav("/reels/", "reels");
  tagNav("/explore/", "explore");
});

setPage();

applySite("instagram", (active) => {
  followingOnly = active.has("suggestedPosts");
  redirectToFollowing();
  scan();
});

// Home links go to the For you feed. Send them to the Following feed instead,
// before Instagram's own click handler runs, so For you never flashes up.
window.addEventListener(
  "click",
  (e) => {
    if (!followingOnly || !isPlainClick(e)) return;
    const link = (e.target as Element | null)?.closest("a[href]");
    const href = link?.getAttribute("href");
    if (href !== "/" && href !== "/?variant=home") return;
    e.preventDefault();
    e.stopPropagation();
    const here = location.pathname + location.search === FOLLOWING_FEED;
    navigate(FOLLOWING_FEED, { replace: here });
    if (here) window.scrollTo({ top: 0 });
  },
  true,
);

new MutationObserver(scan).observe(document.documentElement, {
  childList: true,
  subtree: true,
});
