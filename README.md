# Arctic Turkey

A Brave (and other Chromium browsers) extension that hides the distracting
parts of YouTube and Instagram. Each site has an on/off switch and a list of
toggles. Changes apply to open tabs straight away, without a reload. An
optional tracker counts the time spent on those sites and any others the user
adds.

The popup has two tabs. **Blocker** lists the sites, each with its switch and
how many toggles are on; clicking a site opens its toggles. **Tracker** has
the time tracker. The popup opens on the current page's site if it has one,
and otherwise on whatever was showing last. The bar at the bottom has the
feedback links and a **Donate** button that opens
[ko-fi.com/bilbofroggins](https://ko-fi.com/bilbofroggins).

It was called Cold Turkey until the first store release. The name changed
because "Cold Turkey Blocker" by Cold Turkey Software is already on the
Chrome Web Store, and the company has a pending US trademark on "Cold
Turkey" (serial 99515169). Internal names such as the `data-cold-turkey`
attribute and the npm package name keep the old one.

## Install for development

```sh
task setup     # npm install + the Playwright test browser
task build     # writes dist/
```

In Brave, open `brave://extensions`, turn on **Developer mode**, click
**Load unpacked** and pick the `dist/` folder. After a rebuild, click the
reload arrow on the extension's card. `task watch` rebuilds on every save.

## Features

**YouTube:** home feed, a limit on home feed scrolling (stops after the first
batch, with a Load more button), video sidebar (recommended, live chat,
playlist), end screen video wall, end screen cards, Shorts, Playables (games),
comments, mixes, ads and promotions (YouTube's own "YouTube featured" offers,
sponsored cards and banners on the page; ads that play inside videos are not
affected), video info (buttons, description), top bar (notifications bell),
left navigation (each section), autoplay, annotations, and greyscale for the
player and thumbnails (avatars and channel banners keep their colour).

**Instagram:** home feed (posts from accounts you don't follow, sponsored
posts, suggestion blocks), the "Suggested for you" sidebar, Reels, Explore.
Hiding posts from accounts you don't follow swaps the home page for
Instagram's Following feed and adds a stories row above it, since that feed
has no stories tray of its own.

A parent toggle hides everything its children cover. Switching the parent off
again restores whatever the children were set to.

**Time tracker** (off until switched on): total time for today, the last 7
days or the last 30 days, the average per day, a bar per day, and the time per
site. YouTube and Instagram are tracked by default, each with its own switch.
Other sites can be added by domain (`reddit.com`, or a pasted URL), and
subdomains count toward them. Chrome asks for access to each added site; until
that's allowed the site is listed but not counted. Removing a site gives the
access back and keeps the time already counted. Clear history deletes all
counted time after a second click.

Time counts while a tracked site is the active tab of the focused browser
window. It stops after 2 minutes without keyboard or mouse input unless the
tab is playing sound, and while the screen is locked. Everything stays in
`chrome.storage.local` on this device; days older than a year are dropped.

## How it works

- `src/settings.ts` defines every toggle. The popup is built from it.
- Each content script writes the active toggle ids into a `data-cold-turkey`
  attribute on `<html>`, and the site's CSS hides elements only while their id
  is listed. Nothing is removed from the page.
- YouTube's autoplay and annotations switches are turned off by clicking the
  player's own controls, so YouTube remembers the setting.
- The home feed loads its next batch when a placeholder at its end scrolls
  into view. The scroll limit hides that placeholder, and Load more shows it
  again until one batch has arrived.
- "YouTube featured" offers couldn't be tested on a real offer, because none
  was shown to the test account. The CSS hides every promotion element the
  home grid can hold, and `src/content/youtube.ts` also hides home sections
  labelled "YouTube featured" (English only).
- Instagram's class names are generated, so `src/content/instagram.ts` finds
  posts and blocks by structure and English UI text and tags them with
  `data-ct-*` attributes for the CSS. Other UI languages aren't handled yet.
- The Following feed is `/?variant=following`. `src/content/instagram-nav.ts`
  moves there in-app, the way Instagram's Back button does: it changes the URL
  with the History API and fires `popstate`. `src/content/instagram-stories.ts`
  builds the stories row from `/api/v1/feed/reels_tray/`, the endpoint
  Instagram's own tray reads.
- Opening `/stories/<username>/` by URL gives Instagram's plain story viewer,
  which shows one person and then closes. Instagram's tray opens the gallery
  viewer instead, which goes on to the next person and shows the people
  before and after at the sides, by handing its router the list of reels:
  `go(url, { passthroughProps: { reelIds } })`. The row does the same through
  `src/content/instagram-router.ts`, which runs in the page's own world
  (`"world": "MAIN"`) so it can reach that router. The router isn't a public
  API; if it can't be found, the row falls back to the plain viewer. The
  queue follows the tray's rule: an unseen story plays with the other unseen
  ones, a seen story with all of them, and muted accounts are skipped.
- The story-viewer test drops every request that writes, so running it
  doesn't mark anyone's story as seen.
- The tracker's rules live in `src/tracker.ts` and the counting in
  `src/background/tracker.ts`. The service worker can be stopped at any
  time, so the stretch being counted is kept in `chrome.storage.session` and
  written to the log whenever the active tab, window focus, idle state or
  tracker settings change, and once a minute by an alarm. If the browser
  quits mid-stretch, no more than 3 minutes of it are counted.
- The tracker reads the active tab's URL, which Chrome only shows to an
  extension with access to that site. YouTube and Instagram are covered by
  the manifest's `host_permissions`. Added sites are requested one at a time
  through `optional_host_permissions`, so installing the extension doesn't ask
  for access to every site.

## Tests

The tests load the built extension into Chromium with a logged-in profile and
check every toggle against the live sites. Each test first checks that its
target is visible with the toggle off, so a selector that YouTube or Instagram
has broken fails instead of passing silently.

```sh
task login              # once: log in to YouTube and Instagram, then quit the browser
task test               # all tests, headless
task test -- -g shorts  # only tests matching "shorts"
task test:headed        # watch them run
```

The profile lives in `.profile/` (git-ignored). Tests turn the YouTube
autoplay and annotations switches on and off on the logged-in account. Each
run deletes the profile's `Default/Service Worker` cache first, because
Chrome otherwise keeps running the extension's service worker from an
earlier build.

The test for adding a tracked site stops at Chrome's access prompt, which a
test can't answer. Check the Allow path by hand: add a site, allow it, and
confirm it starts counting.

## Feedback form

The popup's "Request a feature" and "Report a bug" links open a Google Form
in the developer's account. The form is filled in with the type, the site
that was open in the Blocker tab, the extension version, the browser, and which toggles
are on; the user can change or delete any of it. The links stay hidden until
`src/feedback.json` points at a form. To create the form:

```sh
task feedback:form   # copies scripts/feedback-form.gs and opens script.new
# paste it over the sample code, save, Run, allow the permissions,
# then copy the JSON line from the execution log
task feedback:save   # writes the clipboard's JSON to src/feedback.json
task build
```

In the form's Responses tab you can link a Google Sheet and turn on email
notifications for new responses.

## Icon

`src/icons/icon.svg` is the turkey; `src/icons/icon16.svg` is a simpler one
for the 16px toolbar size. Run `task icons` after editing either.

## Packaging

`task package` builds and zips `dist/` into `arctic-turkey.zip`.

## Chrome Web Store

`store/LISTING.md` has every field of the store listing and privacy tab, and
the steps for the first submission.

```sh
task store:assets     # screenshots, promo tiles and store icon in store/
task privacy:publish  # PRIVACY.md -> public gist; URL kept in store/privacy-gist
task package          # arctic-turkey.zip to upload
```

The screenshots are of the real popup, loaded from `dist/` in a fresh
profile, with a made-up month of tracker history. Rerun `task store:assets`
after changing the popup.

### Publish an update

For an **existing** listing, bump `version` in `src/manifest.json` and run
`task publish`. It rebuilds the ZIP, uploads it and submits it for review.
**Google releases it automatically on approval.** The task doesn't change
the version. Use `task package` instead if you only want the ZIP.

One-time setup (Node 22.9+):

1. Follow [Google's OAuth setup](https://developer.chrome.com/docs/webstore/using-api)
   to enable the Chrome Web Store API and create a web OAuth client with
   `https://developers.google.com/oauthplayground` as an authorized redirect URI.
   In OAuth Playground select **Use your own OAuth credentials**, authorize
   `https://www.googleapis.com/auth/chromewebstore` with the store account,
   and exchange the code for a refresh token.
2. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/),
   get the publisher ID from **Publisher → Settings** and Arctic Turkey's
   extension ID from **Package**. Double-check the target before publishing.
3. Put these values in `.env` at the repo root (gitignored, keep private)
   or export them in your shell:

   ```dotenv
   CWS_PUBLISHER_ID=
   CWS_EXTENSION_ID=
   CWS_CLIENT_ID=
   CWS_CLIENT_SECRET=
   CWS_REFRESH_TOKEN=
   ```

If an upload or submission times out, check the dashboard before retrying.
`task test:publish` tests the publishing flow offline, without credentials.

## License

MIT. See [LICENSE](LICENSE).
