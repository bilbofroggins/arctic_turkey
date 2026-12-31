import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

async function request(step, url, options) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const reason = data?.error?.message ?? data?.error ?? response.statusText;
    throw new Error(`${step} failed (HTTP ${response.status}): ${reason}`);
  }
  return data;
}

export async function publish(env, zip, version) {
  for (const key of ["PUBLISHER_ID", "EXTENSION_ID", "CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) {
    if (!env[`CWS_${key}`]?.trim()) throw new Error(`Missing CWS_${key}. See README.md: Publish an update.`);
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(env.CWS_PUBLISHER_ID)) throw new Error("Invalid CWS_PUBLISHER_ID");
  if (!/^[a-p]{32}$/.test(env.CWS_EXTENSION_ID)) throw new Error("Invalid CWS_EXTENSION_ID");

  const { access_token } = await request("OAuth", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: env.CWS_CLIENT_ID,
      client_secret: env.CWS_CLIENT_SECRET,
      refresh_token: env.CWS_REFRESH_TOKEN,
    }),
  });
  if (!access_token) throw new Error("Google did not return an access token");

  const host = "https://chromewebstore.googleapis.com";
  const item = `/v2/publishers/${env.CWS_PUBLISHER_ID}/items/${env.CWS_EXTENSION_ID}`;
  const headers = { Authorization: `Bearer ${access_token}` };
  const upload = await request("Upload", `${host}/upload${item}:upload`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/zip" },
    body: zip,
  });
  let state = upload.uploadState;
  for (let i = 0; state === "IN_PROGRESS" && i < 30; i++) {
    await wait(2000);
    const status = await request("Upload status", `${host}${item}:fetchStatus`, { headers });
    state = status.lastAsyncUploadState;
  }
  if (state !== "SUCCEEDED") throw new Error(`Upload not confirmed (${state}). Check the store dashboard.`);
  if (upload.crxVersion && upload.crxVersion !== version) {
    throw new Error(`Uploaded version ${upload.crxVersion} does not match ${version}. Not submitting.`);
  }

  const result = await request("Submission", `${host}${item}:publish`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ publishType: "DEFAULT_PUBLISH" }),
  });
  if (!["PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS"].includes(result.state)) {
    throw new Error(`Unexpected submission state: ${result.state}. Check the store dashboard.`);
  }
  return result.state;
}

if (process.argv[1] === import.meta.filename) {
  const { version } = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
  try {
    const state = await publish(process.env, readFileSync("arctic-turkey.zip"), version);
    console.log(`Arctic Turkey ${version}: ${state}`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
