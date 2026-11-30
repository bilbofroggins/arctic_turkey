// Saves the JSON line that scripts/feedback-form.gs prints to
// src/feedback.json, after checking it. `task feedback:save` pipes the
// clipboard in; you can also run: node scripts/save-feedback.mjs '<json>'
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const input = (process.argv[2] ?? readFileSync(0, "utf8")).trim();
const fail = (msg) => {
  console.error(`${msg}\nCopy the JSON line from the Apps Script execution log and try again.`);
  process.exit(1);
};

let config;
try {
  // Tolerate the log's timestamp and "Info" prefix if they were copied too.
  config = JSON.parse(input.slice(input.indexOf("{"), input.lastIndexOf("}") + 1));
} catch {
  fail("That isn't the form's JSON.");
}
if (!/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/.test(config.formUrl ?? "")) {
  fail(`formUrl doesn't look like a Google Form link: ${config.formUrl}`);
}
const keys = ["type", "site", "version", "browser", "settings"];
for (const key of keys) {
  if (!/^entry\.\d+$/.test(config.entries?.[key] ?? "")) fail(`entries.${key} is missing or wrong.`);
}

const out = { formUrl: config.formUrl, entries: Object.fromEntries(keys.map((k) => [k, config.entries[k]])) };
const path = resolve(import.meta.dirname, "../src/feedback.json");
writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`);
console.log(`saved ${path}\nRun \`task build\` and reload the extension to show the feedback links.`);
