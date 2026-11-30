// Makes the Chrome Web Store images in store/: two 1280x800 screenshots,
// the 440x280 small promo tile and the 1400x560 marquee tile. The popup is loaded from dist/ in a
// fresh, logged-out profile, set up through its own UI, and the tracker gets
// a made-up month of history, so nothing personal ends up in the images.
// Run it after a build: task store:assets
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "playwright";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
const out = resolve(root, "store");
mkdirSync(out, { recursive: true });

const iconSvg = readFileSync(resolve(root, "src/icons/icon.svg"), "utf8");

// ---- 1. Screenshots of the popup itself ----

const profile = mkdtempSync(resolve(tmpdir(), "cold-turkey-store-"));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  colorScheme: "light",
  deviceScaleFactor: 2,
  // Chrome caps a popup at 600px tall.
  viewport: { width: 340, height: 600 },
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
let [sw] = ctx.serviceWorkers();
sw ??= await ctx.waitForEvent("serviceworker");
const popupUrl = `chrome-extension://${new URL(sw.url()).host}/popup.html`;
const page = await ctx.newPage();
await page.goto(popupUrl);

/** A month of made-up history that tapers off, as if the user is cutting
 * down. Seeded, so the images come out the same every run. */
function fakeLog() {
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const log = {};
  const now = new Date();
  for (let i = 0; i < 30; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const taper = 0.35 + (i / 29) * 0.9;
    const min = (base) => Math.round(base * taper * (0.6 + rand() * 0.8)) * 60_000;
    log[key] = { "youtube.com": min(70), "instagram.com": min(35) };
  }
  return log;
}

async function shoot(name) {
  // Wait for the popup's fonts and layout to settle.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  // A short page is shot whole; a long one as the scrolled-to-top popup
  // window, the way it looks in the browser.
  await page.evaluate(() => window.scrollTo(0, 0));
  const tall = await page.evaluate(() => document.body.scrollHeight > window.innerHeight);
  const path = resolve(out, `raw-${name}.png`);
  await (tall ? page.screenshot({ path }) : page.locator("body").screenshot({ path }));
}

// YouTube's toggles, with a sensible set switched on.
await page.locator("#open-youtube").click();
for (const name of [
  "Hide home feed",
  "Hide video sidebar",
  "Hide end screen feed",
  "Hide Shorts",
  "Hide comments",
  "Disable autoplay",
]) {
  await page.getByRole("checkbox", { name, exact: true }).check();
}
await shoot("youtube");

// The site list, showing the counts (used by the marquee tile).
await page.locator("#back-youtube").click();
await page.locator("#open-instagram").click();
for (const name of ["Hide Reels", "Hide 'Suggested for you' sidebar"]) {
  await page.getByRole("checkbox", { name, exact: true }).check();
}
await page.locator("#back-instagram").click();
await shoot("sites");

// The tracker with a month of history.
await page.evaluate(
  (log) =>
    chrome.storage.local.set({
      tracker: { enabled: true, sites: { youtube: true, instagram: true }, domains: [] },
      trackerTime: log,
    }),
  fakeLog(),
);
await page.reload();
await page.locator("#tab-tracker").click();
await page.locator("#period-week").click();
await shoot("tracker");
await ctx.close();
rmSync(profile, { recursive: true, force: true });

// ---- 2. The store images, laid out around the popup shots ----

const css = `
  * { box-sizing: border-box; margin: 0; }
  body {
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    color: #1a1a1a;
    background: linear-gradient(135deg, #fff4ec 0%, #ffe1d1 100%);
    overflow: hidden;
  }
  .accent { color: #d9481e; }
`;

// The promo tiles are arctic: a deep icy blue with snow falling across it.
const promoCss = `
  body {
    position: relative;
    display: flex; align-items: center; justify-content: center;
    background: linear-gradient(160deg, #0b2a4a 0%, #1d5a8c 55%, #5fb2e0 100%);
    color: #fff; text-align: center;
  }
  body > :not(.snow) { position: relative; z-index: 1; }
  .snow { position: absolute; inset: 0; z-index: 0; }
  .snow .dot { position: absolute; border-radius: 50%; background: #fff; }
  .snow svg { position: absolute; stroke: #fff; stroke-width: 1.6; stroke-linecap: round; fill: none; }
  .badge { display: grid; place-items: center; border-radius: 50%; background: #eef8ff;
    box-shadow: 0 0 0 6px rgba(255, 255, 255, 0.25), 0 10px 30px rgba(0, 20, 50, 0.35); }
  h1 { letter-spacing: -0.02em; text-shadow: 0 2px 12px rgba(0, 20, 50, 0.35); }
`;

/** Six-armed snowflake, drawn in a 24x24 box. */
const flakeSvg = (() => {
  const arms = [0, 60, 120]
    .map(
      (a) => `<g transform="rotate(${a} 12 12)">
        <line x1="12" y1="1" x2="12" y2="23"/>
        <polyline points="9,3.5 12,6 15,3.5"/><polyline points="9,20.5 12,18 15,20.5"/>
      </g>`,
    )
    .join("");
  return (size, x, y, opacity, rotate) =>
    `<svg viewBox="0 0 24 24" style="width:${size}px;height:${size}px;left:${x}px;top:${y}px;opacity:${opacity};transform:rotate(${rotate}deg)">${arms}</svg>`;
})();

/** A layer of snow for a w x h tile: many small dots and a few snowflakes,
 * kept out of the `clear` boxes ([x1, y1, x2, y2]) so text stays readable.
 * Seeded, so the images come out the same every run. */
function snow(w, h, flakes, dots, clear = []) {
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // A random spot whose size x size square misses every clear box.
  const spot = (size) => {
    for (;;) {
      const x = rand() * w - size / 2;
      const y = rand() * h - size / 2;
      const hit = clear.some(([x1, y1, x2, y2]) => x + size > x1 && x < x2 && y + size > y1 && y < y2);
      if (!hit) return [x, y];
    }
  };
  let out = "";
  for (let i = 0; i < dots; i++) {
    const r = 1.5 + rand() * 3.5;
    const [x, y] = spot(r * 2);
    out += `<span class="dot" style="width:${r * 2}px;height:${r * 2}px;left:${x}px;top:${y}px;opacity:${(0.25 + rand() * 0.55).toFixed(2)}"></span>`;
  }
  for (let i = 0; i < flakes; i++) {
    const size = 14 + rand() * 26;
    const [x, y] = spot(size);
    out += flakeSvg(size, x, y, (0.3 + rand() * 0.45).toFixed(2), Math.round(rand() * 60));
  }
  return `<div class="snow">${out}</div>`;
}

const img = (name) =>
  `data:image/png;base64,${readFileSync(resolve(out, `raw-${name}.png`)).toString("base64")}`;

const screenshot = (title, lines, shot) => `
  <style>${css}
    body { width: 1280px; height: 800px; display: flex; align-items: center; gap: 72px; padding: 0 96px; }
    .text { flex: 1; }
    .brand { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 700; margin-bottom: 36px; }
    .brand svg { width: 56px; height: 56px; }
    h1 { font-size: 52px; line-height: 1.1; letter-spacing: -0.02em; margin-bottom: 28px; }
    ul { list-style: none; padding: 0; font-size: 24px; line-height: 1.5; color: #444; }
    li::before { content: "✓  "; color: #d9481e; font-weight: 700; }
    .shot { width: 440px; border-radius: 14px; background: #fff;
      box-shadow: 0 24px 60px rgba(120, 40, 10, 0.25), 0 0 0 1px rgba(0,0,0,0.06); }
  </style>
  <div class="text">
    <div class="brand">${iconSvg}<span>Arctic Turkey</span></div>
    <h1>${title}</h1>
    <ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>
  </div>
  <img class="shot" src="${img(shot)}" />`;

const pages = {
  "screenshot-1.jpg": [
    screenshot(
      `Don't get <span class="accent">sucked in</span>`,
      ["Hide feeds, Shorts and recommendations", "Turn off autoplay and end screens", "Keep what you came for"],
      "youtube",
    ),
    { width: 1280, height: 800 },
  ],
  "screenshot-2.jpg": [
    screenshot(
      `See where your <span class="accent">time</span> goes`,
      ["Optional time tracker", "Today, last 7 or 30 days", "Stays on your device"],
      "tracker",
    ),
    { width: 1280, height: 800 },
  ],
  // The promo tiles follow the store's advice: a saturated background
  // rather than white or light grey, and little text.
  "promo-small.jpg": [
    `<style>${css}${promoCss}
      body { width: 440px; height: 280px; flex-direction: column; gap: 14px; }
      .badge { width: 132px; height: 132px; }
      .badge svg { width: 100px; height: 100px; }
      h1 { font-size: 36px; }
    </style>
    ${snow(440, 280, 7, 45, [[100, 36, 340, 244]])}
    <div class="badge">${iconSvg}</div>
    <h1>Arctic Turkey</h1>`,
    { width: 440, height: 280 },
  ],
  "promo-marquee.jpg": [
    `<style>${css}${promoCss}
      body { width: 1400px; height: 560px; gap: 120px; }
      .brand { display: flex; flex-direction: column; align-items: center; gap: 22px; }
      .badge { width: 220px; height: 220px; }
      .badge svg { width: 168px; height: 168px; }
      h1 { font-size: 64px; }
      p { font-size: 26px; opacity: 0.92; }
      .shot { width: 440px; border-radius: 14px; box-shadow: 0 10px 30px rgba(0, 20, 50, 0.45); }
    </style>
    ${snow(1400, 560, 18, 140, [[200, 80, 640, 475], [730, 160, 1195, 400]])}
    <div class="brand">
      <div class="badge">${iconSvg}</div>
      <h1>Arctic Turkey</h1>
      <p>Hide the feeds. Keep the good parts.</p>
    </div>
    <img class="shot" src="${img("sites")}" />`,
    { width: 1400, height: 560 },
  ],
};

const browser = await chromium.launch();
for (const [file, [html, viewport]] of Object.entries(pages)) {
  const p = await browser.newPage({ viewport });
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  // JPEG: no alpha channel, so the store can't treat any of it as
  // transparent.
  await p.screenshot({ path: resolve(out, file), type: "jpeg", quality: 95 });
  await p.close();
}

// The store icon: 96x96 artwork with 16px of transparent padding on each
// side, as the store's image guidelines ask (the toolbar icons are full size).
const icon = await browser.newPage({ viewport: { width: 128, height: 128 } });
await icon.setContent(
  `<style>html,body{margin:0;background:transparent}svg{width:96px;height:96px;margin:16px;display:block}</style>${iconSvg}`,
);
await icon.screenshot({ path: resolve(out, "icon-store.png"), omitBackground: true });
await browser.close();
for (const name of ["youtube", "sites", "tracker"]) rmSync(resolve(out, `raw-${name}.png`));
console.log("wrote store/: screenshot-{1,2}.jpg, promo-small.jpg, promo-marquee.jpg, icon-store.png");
