# Arctic Turkey privacy policy

Last updated: 30 November 2026

Arctic Turkey is a browser extension that hides distracting parts of YouTube and
Instagram and, if you switch it on, counts the time you spend on those and
other sites you choose. This page says what it stores and where.

**In short: Arctic Turkey has no server. It does not send anything about you or
your browsing to its developer or to anyone else.**

## What it stores

- **Your settings**: which sites and toggles are on. They are kept in
  `chrome.storage.sync`, so if you have turned on sync in your browser, the
  browser copies them to your other signed-in browsers the way it does your
  bookmarks. The developer cannot see them.
- **Time tracker history** (only if you switch the tracker on): for each day,
  the number of minutes spent on each tracked site, recorded by domain (for
  example `youtube.com: 42 min`). No page addresses, titles or content are
  recorded. It is kept in `chrome.storage.local`, on this device only, and
  days older than a year are deleted. "Clear history" in the Tracker tab
  deletes all of it, and removing the extension deletes it too.
- **Which tab of the popup you used last**, so it opens there next time.

## What it reads

- **YouTube and Instagram pages**, to find the parts to hide. This happens in
  your browser; nothing is copied anywhere.
- **The address of the active tab**, only for YouTube, Instagram and sites you
  add to the tracker yourself (the browser asks you to allow each one). It is
  used to decide which site's time to count and is not stored beyond the
  domain and minutes above.
- **Whether you are active**, through the browser's idle state (active, idle
  or locked), so the tracker stops counting when you step away. Key presses
  and mouse movements themselves are not read.
- **Your Instagram stories tray**: when "posts from accounts you don't follow"
  is hidden, Arctic Turkey shows your stories row by asking Instagram for it, from
  the Instagram page, the same way Instagram's own page does. The answer is
  only shown on the page.

## Feedback form

"Request a feature" and "Report a bug" open a Google Form in a new tab. The
form is filled in with the extension version, your browser and operating
system version, which toggles are on, and the site you were looking at in the
popup. Those details are part of the form's web address, so Google receives
them when the tab opens, as it does for any page you open. They reach the
developer only if you press Submit, and you can edit or delete any of them
first. Google Forms handles them under
[Google's privacy policy](https://policies.google.com/privacy).

## Donate button

"Donate" opens the developer's Ko-fi page in a new tab. Arctic Turkey sends
nothing to Ko-fi; anything you do there is covered by
[Ko-fi's privacy policy](https://more.ko-fi.com/privacy).

## What it doesn't do

- No analytics, ads, tracking pixels or third-party code.
- Nothing is sold or shared, used for advertising, or used to work out
  creditworthiness or for lending.
- No remote code: everything the extension runs ships inside it.

The use of information received from Chrome APIs complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/),
including the Limited Use requirements.

## Contact

Questions about this policy: use the extension's "Report a bug" link, or open
the feedback form directly at
https://docs.google.com/forms/d/e/1FAIpQLSdwxmpDuDcrLTv2jBJwdSBF-18jzGwqatY6kLl_STXLbBe2yA/viewform.
If this policy changes, the date at the top changes with it.
