// Opens Instagram's story viewer the way Instagram's own stories tray does.
//
// This file runs in the page's own JavaScript world ("world": "MAIN" in the
// manifest) instead of the extension's isolated one, because it has to reach
// into Instagram's app, and the isolated world can't see the page's objects.
//
// Opening /stories/<username>/ by URL gives the plain viewer: one person's
// story, then back to the feed. The tray instead hands the app's router the
// list of reels to go through:
//
//   dispatcher.go("/stories/<username>/", { passthroughProps: { reelIds } })
//
// The viewer then opens in its gallery mode: after one person's last story it
// moves on to the next person, and the people before and after are shown at
// the sides. The router is the value of a React context,
// CometRouterDispatcherContext, which this file finds by walking React's
// internal tree up from the page's <main>. None of this is a public API. If
// any of it is missing, the event is left alone and instagram-nav.ts opens
// the plain viewer instead.
//
// Nothing here has extension privileges. It can only do what Instagram's own
// scripts can do.
import { OPEN_STORIES_EVENT, type OpenStoriesRequest } from "./instagram-nav";

interface RouterDispatcher {
  go(url: string, options: { passthroughProps: { reelIds: string[] } }): void;
}

declare global {
  interface Window {
    /** Instagram's module loader. It returns the named module, or throws if
     * there's no such module. */
    require?: (name: string) => unknown;
  }
}

interface Fiber {
  type: unknown;
  memoizedProps: unknown;
  return: Fiber | null;
}

const USERNAME = /^[A-Za-z0-9._]+$/;
const REEL_ID = /^\d+$/;

/** The request from the event, or null if it isn't a valid one. Any page
 * script can fire the event, so check everything. */
function parseRequest(detail: unknown): OpenStoriesRequest | null {
  if (typeof detail !== "string") return null;
  const req = JSON.parse(detail) as Partial<OpenStoriesRequest> | null;
  const username = req?.username;
  const reelIds = req?.reelIds;
  if (typeof username !== "string" || !USERNAME.test(username)) return null;
  if (!Array.isArray(reelIds) || reelIds.length === 0) return null;
  if (!reelIds.every((id) => typeof id === "string" && REEL_ID.test(id))) return null;
  return { username, reelIds };
}

/** Instagram's router, from the nearest CometRouterDispatcherContext provider
 * above <main>. */
function routerDispatcher(): RouterDispatcher | null {
  if (typeof window.require !== "function") return null;
  const context = window.require("CometRouterDispatcherContext");
  const main = document.querySelector("main");
  if (!context || !main) return null;
  // React keeps each element's fiber under __reactFiber$<random suffix>.
  // Only type, memoizedProps and return are read, and each is checked.
  const entry = Object.entries(main).find(([key]) => key.startsWith("__reactFiber$"));
  let fiber: Fiber | null = entry?.[1] ?? null;
  for (; fiber; fiber = fiber.return) {
    // In React 19 the context is its own provider. React 18 used
    // context.Provider, whose _context points back to the context.
    const type = fiber.type as { _context?: unknown } | null;
    const provides = type === context || type?._context === context;
    const value = (fiber.memoizedProps as { value?: Partial<RouterDispatcher> } | null)?.value;
    if (provides && typeof value?.go === "function") return value as RouterDispatcher;
  }
  return null;
}

window.addEventListener(OPEN_STORIES_EVENT, (e) => {
  try {
    const req = parseRequest((e as CustomEvent).detail);
    const dispatcher = req && routerDispatcher();
    if (!req || !dispatcher) return;
    dispatcher.go(`/stories/${req.username}/`, { passthroughProps: { reelIds: req.reelIds } });
    e.preventDefault();
  } catch (err) {
    console.warn("[Arctic Turkey] couldn't open the story viewer:", err);
  }
});
