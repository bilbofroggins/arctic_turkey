# Chrome Web Store listing

Everything to paste into the
[Developer Dashboard](https://chrome.google.com/webstore/devconsole), tab by
tab. Images in this folder come from `task store:assets`; the zip from
`task package`.

## Before the first upload (once)

1. Register at https://chrome.google.com/webstore/devconsole with the Google
   account that should own the listing. It costs a one-time US$5.
2. In **Account**, set and verify the contact email, and answer whatever the
   dashboard asks there (e.g. a trader/non-trader declaration). The exact
   fields weren't checked when this was written.
3. The privacy policy is published at https://gist.github.com/bilbofroggins/6cebbff393e866d899b3b320af1b1d2e.
   After editing `PRIVACY.md`, run `task privacy:publish` to update it.

## Package

`task package` → upload `arctic-turkey.zip` with **Add new item**.

## Store listing tab

**Description** (the summary under the title comes from the manifest:
"Hide feeds, recommendations and other distractions on YouTube and Instagram,
and optionally track your time on social media.")

```
Arctic Turkey is for when you open YouTube to watch one video and look up an hour later. Home feeds, Shorts, Reels, autoplay and "up next" walls are built to keep you scrolling. Arctic Turkey hides them, so you get what you came for and leave.

It works on YouTube and Instagram so far.

HOW IT WORKS
• Click the Arctic Turkey icon in the toolbar, pick a site, and switch on the parts you want gone. Each site also has one switch to turn everything off for it.
• On those sites, Arctic Turkey adds a stylesheet that hides the parts you switched on. It all happens inside your browser; nothing goes through a server.
• Changes apply to open tabs straight away, with no reload. Nothing is deleted, only hidden: switch a toggle off and that part comes back.
• The time tracker is off until you switch it on. Then it counts minutes while a tracked site is the active tab and you're at the computer. It stops when you've been idle for 2 minutes (unless a video is still playing) or lock the screen.

YOUTUBE
• Hide the home feed, or let it show one batch with a "Load more" button
• Hide Shorts, Playables, mixes and comments
• Hide the recommended videos sidebar, live chat and playlist
• Hide the end-screen video wall and end-screen cards
• Turn off autoplay and annotations
• Hide sponsored cards, banners and YouTube's own promotions on the page
• Tidy the video info, top bar and left navigation section by section
• Greyscale the player and thumbnails to make them less eye-catching

INSTAGRAM
• Hide posts from accounts you don't follow, sponsored posts and suggestion blocks (the home page switches to your Following feed, with your stories row)
• Hide the "Suggested for you" sidebar
• Hide Reels and Explore

TIME TRACKER (optional)
• Time spent today, over the last 7 days or 30 days, with a bar per day
• YouTube and Instagram by default; add any other site you like

PRIVACY
Arctic Turkey has no server and no account. It does not send your settings, your browsing or your time to the developer or to anyone else.
• It can't see your browsing history. It doesn't ask for Chrome's "history" or "tabs" permission, so Chrome only lets it see a tab's address on YouTube, Instagram and any site you add to the tracker yourself. Chrome asks you to allow each one.
• It reads YouTube and Instagram pages only to find the parts to hide. Nothing from the page is copied or saved.
• The tracker saves only minutes per day for each tracked site (for example "youtube.com: 42 min"). It doesn't save page addresses, titles or what you watched. The data stays on this device and days older than a year are deleted. "Clear history" in the Tracker tab, or removing the extension, deletes all of it.
• Your settings are saved in your browser's synced storage, so they follow you to your other signed-in browsers the way bookmarks do. The developer can't see them.
• No analytics, ads, tracking or third-party code. Everything the extension runs ships inside it.
• "Report a bug" and "Request a feature" open a Google Form filled in with your browser version and which toggles are on. It reaches the developer only if you press Submit.
Full privacy policy: https://gist.github.com/bilbofroggins/6cebbff393e866d899b3b320af1b1d2e

Works in Chrome, Brave and other Chromium browsers.

Arctic Turkey is free. If it gives you some time back, there's a Donate button in the popup.
```

**Category:** Productivity → Workflow & Planning (where Cold Turkey Blocker,
the best-known blocker, is listed).

**Language:** English

**Graphic assets**

| Field | File |
|---|---|
| Store icon (128×128) | `store/icon-store.png` (96px turkey with 16px transparent padding, as the store's image guidelines ask) |
| Screenshots (1280×800) | `store/screenshot-1.jpg`, `store/screenshot-2.jpg` |
| Small promo tile (440×280) | `store/promo-small.jpg` |
| Marquee promo tile (1400×560) | `store/promo-marquee.jpg` (optional; only needed to be eligible for the store's marquee feature) |

**Additional fields**

- Official URL: none
- Homepage URL: the privacy-policy gist, or leave empty
- Support URL: the feedback form,
  `https://docs.google.com/forms/d/e/1FAIpQLSdwxmpDuDcrLTv2jBJwdSBF-18jzGwqatY6kLl_STXLbBe2yA/viewform`
- Mature content: off

## Privacy tab

**Single purpose description**

```
Arctic Turkey helps people cut down on distracting social media. It hides feeds, recommendations, Shorts, Reels and similar parts of YouTube and Instagram, and can optionally count how much time the user spends on those (and other user-chosen) sites so they can see whether it is working.
```

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's toggle settings (storage.sync), and the optional time tracker's settings and per-day minutes per site (storage.local, on the device only). |
| `idle` | The optional time tracker stops counting when the user is idle for 2 minutes or the screen is locked, so it only counts time actually spent. |
| `alarms` | The optional time tracker writes the time being counted once a minute, so it isn't lost when the service worker is stopped. |
| Host permission `https://www.youtube.com/*`, `https://www.instagram.com/*` | Content scripts and CSS hide the parts of these two sites the user switched off (feeds, Shorts, Reels, recommendations). The tracker also reads the active tab's address on these sites to count time spent on them. |
| Optional host permission `*://*/*` | Only requested, one site at a time, when the user adds a site to the time tracker (e.g. reddit.com), so the tracker can see when that site is the active tab. Nothing is requested at install. Removing the site gives the access back. |

**Remote code:** No, I am not using remote code.

**Data usage** — tick:

- [x] **Web history** — the optional tracker stores minutes per day per
  tracked domain, on the device only.

Leave the others unticked. (Settings aren't user data in the store's sense;
the feedback form opens only when the user clicks a feedback link, and its
answers reach the developer only if they press Submit.)

Tick all three certifications (not sold to third parties; not used for
unrelated purposes; not used for creditworthiness or lending).

**Privacy policy URL:** https://gist.github.com/bilbofroggins/6cebbff393e866d899b3b320af1b1d2e
(from `task privacy:publish`; the URL is kept in `store/privacy-gist`).

## Distribution tab

- Payments: Free
- Visibility: Public (or Unlisted for a soft launch: only people with the link
  can find it)
- Regions: All regions

## Test instructions tab

```
No login or account is needed for the extension itself. To check it:
1. Open https://www.youtube.com/, click the toolbar icon, open YouTube, and switch on "Hide home feed" or "Hide Shorts". The page updates without a reload.
2. Instagram features need an Instagram account; the YouTube features cover the same mechanism.
3. Tracker tab: switch on "Track time", keep a YouTube tab active for a minute, then reopen the popup to see the time.
```

## Then

Click **Submit for review**. Once it is live, put the store link in the
README.
