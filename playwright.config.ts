import { defineConfig } from "@playwright/test";

// The tests drive the real sites with the logged-in profile in .profile/
// (create it with `task login`). A Chromium profile can only be open in one
// browser at a time, so everything runs in one worker, one test at a time.
export default defineConfig({
  testDir: "tests",
  globalSetup: "./tests/global-setup.ts",
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
});
