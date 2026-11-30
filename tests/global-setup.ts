import { execFileSync } from "node:child_process";
import { existsSync, readlinkSync } from "node:fs";
import { resolve } from "node:path";

export default function globalSetup(): void {
  const root = resolve(import.meta.dirname, "..");
  const profile = resolve(root, ".profile");
  if (!existsSync(profile)) {
    throw new Error("No test profile. Run `task login` and log in to YouTube and Instagram first.");
  }
  // Chromium leaves a SingletonLock symlink ("host-pid") while a browser has
  // the profile open. Fail with a clear message instead of a launch error.
  try {
    const pid = Number(readlinkSync(resolve(profile, "SingletonLock")).split("-").pop());
    process.kill(pid, 0);
    throw new Error(`The test profile is open in another browser (pid ${pid}). Quit it first.`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("The test profile")) throw err;
    // No lock, or a stale lock from a browser that has exited.
  }
  execFileSync("node", [resolve(root, "scripts/build.mjs")], { stdio: "inherit" });
}
