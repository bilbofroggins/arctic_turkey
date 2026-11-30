/**
 * Creates the Google Form that the popup's "Request a feature" and "Report a
 * bug" links open. Run it once, in your own Google account:
 *
 *   1. `task feedback:form` copies this file and opens a new Apps Script
 *      project (script.new).
 *   2. Replace the sample code with this file, save, and click Run. Allow the
 *      permissions it asks for (it only creates this form).
 *   3. Copy the line of JSON it prints in the Execution log, then run
 *      `task feedback:save` to write it to src/feedback.json.
 *
 * The choice labels below must match FEEDBACK_CHOICES in src/feedback.ts.
 */
function createColdTurkeyFeedbackForm() {
  const form = FormApp.create("Arctic Turkey feedback", /* isPublished= */ false);
  form
    .setDescription("Report a bug or ask for a feature in the Arctic Turkey browser extension.")
    .setConfirmationMessage("Thanks! Your message has been sent to the developer.")
    .setCollectEmail(false)
    .setAllowResponseEdits(false)
    .setLimitOneResponsePerUser(false);

  const type = form
    .addMultipleChoiceItem()
    .setTitle("What is this about?")
    .setChoiceValues(["Bug report", "Feature request"])
    .setRequired(true);
  const site = form
    .addMultipleChoiceItem()
    .setTitle("Which site?")
    .setChoiceValues(["YouTube", "Instagram", "Something else"]);
  form
    .addParagraphTextItem()
    .setTitle("Your message")
    .setHelpText(
      "For a bug: what you did, what happened, and what you expected. " +
        "For a feature: what you'd like and why.",
    )
    .setRequired(true);
  form
    .addTextItem()
    .setTitle("Your email (optional)")
    .setHelpText("Only if you'd like a reply.")
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());

  form
    .addSectionHeaderItem()
    .setTitle("Filled in automatically")
    .setHelpText("These help track down problems. You can change or delete them.");
  const version = form.addTextItem().setTitle("Extension version");
  const browser = form.addTextItem().setTitle("Browser");
  const settings = form.addParagraphTextItem().setTitle("Settings");

  form.setPublished(true);

  // A pre-filled link shows which entry.N parameter belongs to which question.
  const markers = {
    type: "Bug report",
    site: "YouTube",
    version: "ct-version",
    browser: "ct-browser",
    settings: "ct-settings",
  };
  const prefilled = form
    .createResponse()
    .withItemResponse(type.createResponse(markers.type))
    .withItemResponse(site.createResponse(markers.site))
    .withItemResponse(version.createResponse(markers.version))
    .withItemResponse(browser.createResponse(markers.browser))
    .withItemResponse(settings.createResponse(markers.settings))
    .toPrefilledUrl();

  const entries = {};
  for (const [, id, raw] of prefilled.matchAll(/(entry\.\d+)=([^&]*)/g)) {
    const value = decodeURIComponent(raw.replace(/\+/g, " "));
    const key = Object.keys(markers).find((k) => markers[k] === value);
    if (key) entries[key] = id;
  }
  const missing = Object.keys(markers).filter((k) => !entries[k]);
  if (missing.length) throw new Error(`Couldn't find entry ids for: ${missing.join(", ")}`);

  Logger.log("Form editor (responses, email alerts): " + form.getEditUrl());
  Logger.log("Copy the next line, then run `task feedback:save`:");
  Logger.log(JSON.stringify({ formUrl: form.getPublishedUrl(), entries }));
}
