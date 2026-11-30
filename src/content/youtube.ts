// YouTube content script. Most features are pure CSS (youtube.css). The two
// player settings, autoplay and annotations, are changed by clicking YouTube's
// own controls, the same way a user would, so YouTube remembers the choice.
// The rest adds the home feed's Load more button and marks promotions that
// CSS can't recognise by element name.
import { applySite, frameThrottle, mark } from "./common";

let active: ReadonlySet<string> = new Set();
// How many times the settings menu has been opened to create its switches on
// this page. Capped so a menu that never fills in isn't clicked forever.
let menuPrimeAttempts = 0;
const MAX_MENU_PRIME_ATTEMPTS = 3;

/** Turns off the autoplay ("autonav") switch in the player controls. */
function enforceAutoplayOff(): void {
  const knob = document.querySelector(
    '#movie_player .ytp-autonav-toggle-button[aria-checked="true"]',
  );
  const button = knob?.closest("button");
  if (button instanceof HTMLElement) button.click();
}

/** Turns off the player's "Annotations" setting. Its switch only exists once
 * the settings menu has been opened, so the menu is opened and closed once in
 * the same task, before the browser paints. */
function enforceAnnotationsOff(): void {
  const player = document.querySelector("#movie_player");
  if (!player) return;
  const settingsButton = player.querySelector(".ytp-settings-button");
  const findItem = (): Element | undefined =>
    [...player.querySelectorAll('.ytp-settings-menu [role="menuitemcheckbox"]')].find(
      (el) => el.querySelector(".ytp-menuitem-label")?.textContent?.trim() === "Annotations",
    );
  let item = findItem();
  if (
    !item &&
    menuPrimeAttempts < MAX_MENU_PRIME_ATTEMPTS &&
    settingsButton instanceof HTMLElement &&
    !player.querySelector('.ytp-settings-menu [role="menuitemcheckbox"]')
  ) {
    menuPrimeAttempts++;
    settingsButton.click();
    settingsButton.click();
    item = findItem();
  }
  if (item?.getAttribute("aria-checked") === "true" && item instanceof HTMLElement) {
    item.click();
  }
}

const HOME_GRID = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer';
const LOAD_MORE_ID = "ct-load-more";
const LOADING_ATTR = "data-ct-loading";
// Give up waiting for a batch after this long, so the button comes back.
const LOAD_TIMEOUT_MS = 10_000;

interface PendingLoad {
  grid: Element;
  itemCount: number;
  timer: number;
}
let pendingLoad: PendingLoad | undefined;

function finishLoad(): void {
  if (!pendingLoad) return;
  clearTimeout(pendingLoad.timer);
  pendingLoad.grid.removeAttribute(LOADING_ATTR);
  pendingLoad = undefined;
}

/** Lets the home grid load one more batch. Showing the grid's hidden loading
 * placeholder, which sits right above the button, makes YouTube fetch the next
 * batch as if the user had scrolled to it. */
function loadMore(grid: Element, contents: Element): void {
  finishLoad();
  grid.setAttribute(LOADING_ATTR, "");
  pendingLoad = {
    grid,
    itemCount: contents.childElementCount,
    timer: window.setTimeout(finishLoad, LOAD_TIMEOUT_MS),
  };
}

/** Puts the Load more button under the home grid. youtube.css decides when it
 * shows: only while scrolling is limited and there is more to load. */
function ensureLoadMoreButton(): void {
  const contents = document.querySelector(`${HOME_GRID} > #contents`);
  const grid = contents?.parentElement;
  if (!contents || !grid) return;
  if (pendingLoad && contents.childElementCount > pendingLoad.itemCount) finishLoad();
  const existing = grid.querySelector(`:scope > #${LOAD_MORE_ID}`);
  if (existing && existing.previousElementSibling === contents) return;
  existing?.remove();
  const button = document.createElement("button");
  button.id = LOAD_MORE_ID;
  button.type = "button";
  button.textContent = "Load more videos";
  button.addEventListener("click", () => loadMore(grid, contents));
  contents.after(button);
}

// The label YouTube puts on its own offers. English only, so the CSS element
// rules in youtube.css are the main way these are hidden.
const PROMO_LABEL = "YouTube featured";

/** Marks home feed sections that carry YouTube's "YouTube featured" label. */
function markPromotions(): void {
  for (const section of document.querySelectorAll(`${HOME_GRID} ytd-rich-section-renderer`)) {
    mark(section, "data-ct-promo", section.textContent?.includes(PROMO_LABEL) ?? false);
  }
}

const enforce = frameThrottle(() => {
  if (active.has("autoplay")) enforceAutoplayOff();
  if (active.has("annotations")) enforceAnnotationsOff();
  // The home page stays in the document, hidden, after leaving it, so only
  // look at it while it is the page being shown.
  const onHome = location.pathname === "/";
  if (active.has("limitScroll") && onHome) ensureLoadMoreButton();
  else finishLoad();
  if (active.has("promotions") && onHome) markPromotions();
});

const JS_FEATURES = ["autoplay", "annotations", "limitScroll", "promotions"];

let observer: MutationObserver | undefined;

function update(next: ReadonlySet<string>): void {
  active = next;
  const needsJs = JS_FEATURES.some((id) => active.has(id));
  if (needsJs && !observer) {
    // The player is rebuilt and its switches reset on many navigations, so
    // keep watching rather than acting once.
    observer = new MutationObserver(enforce);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-checked"],
    });
  } else if (!needsJs && observer) {
    observer.disconnect();
    observer = undefined;
  }
  if (needsJs) enforce();
}

// A new page (YouTube navigates without reloading) gets a new player menu.
document.addEventListener("yt-navigate-finish", () => {
  menuPrimeAttempts = 0;
  enforce();
});

applySite("youtube", update);
