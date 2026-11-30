import { activeIds, watchSettings, type SiteId } from "../settings";

// Each active toggle id is written into one space-separated attribute on
// <html>. The site's stylesheet matches it with html[data-cold-turkey~="id"],
// so the CSS rules apply as soon as the attribute is set and stop as soon as it
// is removed, with no page reload.
export const ATTR = "data-cold-turkey";

let current = new Set<string>();

function writeAttr(): void {
  const value = [...current].sort().join(" ");
  const html = document.documentElement;
  if (value) {
    if (html.getAttribute(ATTR) !== value) html.setAttribute(ATTR, value);
  } else if (html.hasAttribute(ATTR)) {
    html.removeAttribute(ATTR);
  }
}

/** Starts applying a site's settings. onChange runs after every update, so a
 * site script can start or stop its JavaScript-driven features. */
export function applySite(
  site: SiteId,
  onChange?: (active: ReadonlySet<string>) => void,
): void {
  watchSettings((settings) => {
    current = activeIds(settings, site);
    writeAttr();
    onChange?.(current);
  });
  // Put the attribute back if the page rewrites <html> attributes.
  new MutationObserver(writeAttr).observe(document.documentElement, {
    attributes: true,
    attributeFilter: [ATTR],
  });
}

/** Sets or clears a marker attribute on an element. */
export function mark(el: Element, name: string, on: boolean): void {
  if (on) {
    if (!el.hasAttribute(name)) el.setAttribute(name, "");
  } else if (el.hasAttribute(name)) {
    el.removeAttribute(name);
  }
}

/** Runs fn at most once per animation frame however many times it is
 * scheduled. Keeps MutationObserver callbacks cheap on busy pages. */
export function frameThrottle(fn: () => void): () => void {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn();
    });
  };
}
