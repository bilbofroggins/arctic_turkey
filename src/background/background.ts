// Service worker. It writes a complete settings object on install and update,
// so new toggles show up in storage with their default values, and runs the
// optional time tracker.
import { loadSettings, saveSettings } from "../settings";
import { startTracker } from "./tracker";

chrome.runtime.onInstalled.addListener(() => {
  void loadSettings().then(saveSettings);
});

startTracker();
