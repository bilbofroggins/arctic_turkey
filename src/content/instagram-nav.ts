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
