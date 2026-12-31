import assert from "node:assert/strict";
import test from "node:test";
import { publish } from "./publish.mjs";

const env = {
  CWS_PUBLISHER_ID: "test-publisher",
  CWS_EXTENSION_ID: "abcdefghijklmnopabcdefghijklmnop",
  CWS_CLIENT_ID: "client",
  CWS_CLIENT_SECRET: "secret",
  CWS_REFRESH_TOKEN: "refresh+token",
};
const zip = Buffer.from("test package");
const host = "https://chromewebstore.googleapis.com";
const item = `/v2/publishers/test-publisher/items/${env.CWS_EXTENSION_ID}`;

function mockGoogle(t, ...responses) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, ...options });
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(options.body.get("refresh_token"), env.CWS_REFRESH_TOKEN);
      return Response.json({ access_token: "test-token" });
    }
    assert.equal(options.headers.Authorization, "Bearer test-token");
    return Response.json(responses.shift());
  });
  return calls;
}

test("waits for the ZIP to finish uploading before submitting for automatic release", async (t) => {
  const calls = mockGoogle(t,
    { uploadState: "IN_PROGRESS" },
    { lastAsyncUploadState: "SUCCEEDED" },
    { state: "PENDING_REVIEW" },
  );
  assert.equal(await publish(env, zip, "1.2.3"), "PENDING_REVIEW");
  assert.deepEqual(calls.map(({ method = "GET", url }) => `${method} ${url}`), [
    "POST https://oauth2.googleapis.com/token",
    `POST ${host}/upload${item}:upload`,
    `GET ${host}${item}:fetchStatus`,
    `POST ${host}${item}:publish`,
  ]);
  assert.equal(calls[1].body, zip);
  assert.deepEqual(JSON.parse(calls[3].body), { publishType: "DEFAULT_PUBLISH" });
});

test("never submits a failed upload or a different version", async (t) => {
  const calls = mockGoogle(t,
    { uploadState: "FAILED" },
    { uploadState: "SUCCEEDED", crxVersion: "1.2.2" },
  );
  await assert.rejects(publish(env, zip, "1.2.3"), /FAILED/);
  await assert.rejects(publish(env, zip, "1.2.3"), /does not match/);
  assert.equal(calls.length, 4);
});
