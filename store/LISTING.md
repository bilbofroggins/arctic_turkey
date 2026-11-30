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
Arctic Turkey hides the parts of YouTube and Instagram that are built to keep you scrolling, and leaves the parts you came for.

Each site has one on/off switch and a toggle for every distraction. Changes apply to open tabs straight away, no reload needed. Nothing is deleted from the page, only hidden, so switching a toggle off brings it right back.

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

TIME TRACKER (optional, off until you switch it on)
• Time spent today, over the last 7 days or 30 days, with a bar per day
• YouTube and Instagram by default; add any other site you like
• Counts only while the site is the active tab and you're using the computer
• Stays on your device: no account, no server, no analytics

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
| Screenshots (1280×800) | `store/screenshot-1.jpg`, `store/screenshot-2.jpg`, `store/screenshot-3.jpg` |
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
the feedback form is filled in by the user on Google Forms and only sent if
they press Submit, and the extension doesn't send it.)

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
