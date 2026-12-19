// In-app navigation for Instagram. Setting location would reload the whole
// app. Instead, change the URL with the History API and fire popstate, which
// Instagram's router listens for, the same way it handles the Back button.
// Content scripts share the page's history and window events, so this works
// from the isolated world.

export function navigate(url: string, { replace = false } = {}): void {
  if (replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
}

/** True for a plain left click, the kind a link handles in the same tab.
 * Clicks with a modifier key open new tabs or windows, so leave those alone. */
export function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** The event that asks instagram-router.ts, which runs in the page's own
 * world, to open the story viewer. Its detail is an OpenStoriesRequest as
 * JSON, and the router cancels the event once the viewer is opening. */
export const OPEN_STORIES_EVENT = "arctic-turkey:open-stories";

export interface OpenStoriesRequest {
  /** Whose story to open. */
  username: string;
  /** The reels the viewer goes through, in order, including username's own.
   * A reel id is its owner's user id. */
  reelIds: string[];
}

/** Opens a story in Instagram's viewer with the other reels queued around it,
 * the way Instagram's own stories tray does. The viewer then moves on to the
 * next person and shows the people before and after at the sides. If that
 * doesn't work, which happens when Instagram's internals change, it opens
 * the plain viewer, which only shows one person's story. */
export function openStories(req: OpenStoriesRequest): void {
  const event = new CustomEvent(OPEN_STORIES_EVENT, {
    cancelable: true,
    detail: JSON.stringify(req),
  });
  const opened = !window.dispatchEvent(event);
  if (!opened) navigate(`/stories/${req.username}/`);
}
