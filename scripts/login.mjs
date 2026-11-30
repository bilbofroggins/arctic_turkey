// Opens the test browser profile (.profile/) so you can log in to the sites
// once. The automated tests reuse this profile and its cookies.
//
// The browser is started directly rather than through Playwright, so it has no
// automation flags. Google refuses sign-in from browsers it sees as automated.
// --use-mock-keychain matches what Playwright passes, so the cookies saved here
// can be decrypted when Playwright opens the same profile later.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const root = resolve(import.meta.dirname, "..");
const profile = resolve(root, ".profile");
mkdirSync(profile, { recursive: true });

const args = [
  `--user-data-dir=${profile}`,
  "--use-mock-keychain",
  "--password-store=basic",
  "--no-first-run",
  "--no-default-browser-check",
  "https://www.youtube.com/",
  "https://www.instagram.com/",
];

const child = spawn(chromium.executablePath(), args, { stdio: "ignore" });
console.log("Log in to YouTube and Instagram in the window that opened,");
console.log("then quit the browser (Cmd+Q) so the tests can use the profile.");
child.on("exit", () => console.log("Browser closed; profile saved to .profile/"));
