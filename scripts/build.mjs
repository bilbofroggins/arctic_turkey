// Builds the extension into dist/. Usage: node scripts/build.mjs [--watch]
//
// esbuild bundles each TypeScript entry point into one file. The manifest,
// HTML, CSS and icons are copied as they are. The CSS uses native nesting,
// which Chromium has supported since version 120, the manifest's minimum.
import * as esbuild from "esbuild";
import { cpSync, mkdirSync, rmSync, watch } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const src = resolve(root, "src");
const dist = resolve(root, "dist");
const watching = process.argv.includes("--watch");

const STATIC = [
  ["manifest.json", "manifest.json"],
  ["popup/popup.html", "popup.html"],
  ["popup/popup.css", "popup.css"],
  ["content/youtube.css", "youtube.css"],
  ["content/instagram.css", "instagram.css"],
  ["icons", "icons"],
];

function copyStatic() {
  for (const [from, to] of STATIC) {
    cpSync(resolve(src, from), resolve(dist, to), { recursive: true });
  }
}

const options = {
  entryPoints: {
    background: resolve(src, "background/background.ts"),
    youtube: resolve(src, "content/youtube.ts"),
    instagram: resolve(src, "content/instagram.ts"),
    // Runs in the page's own world. See the comment at its top.
    "instagram-router": resolve(src, "content/instagram-router.ts"),
    popup: resolve(src, "popup/popup.ts"),
  },
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome120",
  sourcemap: watching ? "inline" : false,
  logLevel: "info",
};

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
copyStatic();

if (watching) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  watch(src, { recursive: true }, (_event, file) => {
    if (file && !file.endsWith(".ts")) {
      copyStatic();
      console.log(`copied static files (${file} changed)`);
    }
  });
  console.log("Watching src/. Reload the extension in the browser after a change.");
} else {
  await esbuild.build(options);
}
