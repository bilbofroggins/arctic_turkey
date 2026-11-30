// Service worker. It writes a complete settings object on install and update,
// so new toggles show up in storage with their default values.
import { loadSettings, saveSettings } from "../settings";

chrome.runtime.onInstalled.addListener(() => {
  void loadSettings().then(saveSettings);
});
