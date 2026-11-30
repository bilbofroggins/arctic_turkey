# Cold Turkey

A Brave (and other Chromium browsers) extension that hides the distracting
parts of YouTube and Instagram. Each site has an on/off switch and a list of
toggles. Changes apply to open tabs straight away, without a reload.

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
- The story-viewer test drops every request that writes, so running it
  doesn't mark anyone's story as seen.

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
autoplay and annotations switches on and off on the logged-in account.

## Feedback form

The popup's "Request a feature" and "Report a bug" links open a Google Form
in the developer's account. The form is filled in with the type, the site
tab that was showing, the extension version, the browser, and which toggles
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

`task package` builds and zips `dist/` into `cold-turkey.zip`.
