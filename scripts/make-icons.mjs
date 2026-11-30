// Renders src/icons/icon.svg to the PNG sizes the manifest lists. The 16px
// toolbar size uses src/icons/icon16.svg if it exists: a simpler drawing with
// fewer, fatter feathers that stays readable at that size.
// Run it after changing an SVG: task icons
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const dir = resolve(import.meta.dirname, "../src/icons");
const svgFor = (size) => {
  const small = resolve(dir, `icon${size}.svg`);
  return readFileSync(existsSync(small) ? small : resolve(dir, "icon.svg"), "utf8");
};
const browser = await chromium.launch();
for (const size of [16, 32, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svgFor(size)}`,
  );
  await page.screenshot({ path: resolve(dir, `icon${size}.png`), omitBackground: true });
  await page.close();
}
await browser.close();
console.log("wrote icons to src/icons/");
