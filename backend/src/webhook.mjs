// Authenticated ingress: send only a digest of verified raw bytes to the event hub.
import { hubStub } from "./realtime-auth.mjs";
export const MAX_BODY = 256 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const REPO = "congnin/second-brain";
const BRANCH = "refs/heads/main";
const CLOUD_FILE = "01-Projects/My-Reading-Space/cloud-state-v1.json";
const ENGLISH_DIR = "03-Resources/English/";

export async function verifySignature(secret, bytes, signature) {
  if (typeof signature !== "string" || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const sig = Uint8Array.from(signature.slice(7).match(/../g), part => parseInt(part, 16));
  return crypto.subtle.verify("HMAC", key, sig, bytes);
}

async function readBoundedBody(request) {
  const length = request.headers.get("content-length");
  if (length !== null && Number(length) > MAX_BODY) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

// Only coarse invalidation categories leave the Worker. No IDs, filenames,
// paths, commit metadata, payload or user data are forwarded.
const SCOPES = ["metadata", "translations", "articles", "learning"];
function scopeForPath(path) {
  if (path === CLOUD_FILE) return "metadata";
  if (path === "03-Resources/Learning/index.json") return "learning";
  if (/^03-Resources\/English\/reading-tutor\/issue-[1-9]\d*\.json$/.test(path)) return "translations";
  if (path.startsWith(ENGLISH_DIR + "articles/") && path.endsWith(".json")) return "articles";
  return null;
}

// [] = known unrelated, null = uncertain (catch up all), array = precise hint.
// Never assume a partial, forced or malformed push has no relevant changes.
export function pushScopes(payload) {
  if (payload.ref !== BRANCH || payload.deleted === true) return [];
  const commits = payload.commits;
  if (payload.forced === true || payload.created === true ||
      !Array.isArray(commits) || commits.length === 0 ||
      !Number.isSafeInteger(payload.size) || payload.size !== commits.length ||
      commits.length >= 2048) return null;
  const found = new Set();
  for (const commit of commits) {
    for (const field of ["added", "modified", "removed"]) {
      const paths = commit?.[field];
      if (!Array.isArray(paths) || paths.some(p => typeof p !== "string")) return null;
      for (const path of paths) { const scope = scopeForPath(path); if (scope) found.add(scope); }
    }
  }
  return SCOPES.filter(scope => found.has(scope));
}
export function classifyPush(payload) {
  return pushScopes(payload)?.length === 0 ? "ignored" : "accepted";
}

export async function handleWebhook(request, env, respond) {
  if (request.method !== "POST")
    return respond({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  const secret = env?.GITHUB_WEBHOOK_SECRET;
  if (typeof secret !== "string" || secret.length < 32)
    return respond({ error: "webhook_unavailable" }, 503);
  const signature = request.headers.get("x-hub-signature-256");
  if (!signature || !/^sha256=[0-9a-f]{64}$/i.test(signature))
    return respond({ error: "unauthorized" }, 401);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return respond({ error: "unsupported_media_type" }, 415);
  const delivery = request.headers.get("x-github-delivery");
  if (!delivery || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(delivery))
    return respond({ error: "invalid_delivery" }, 400);
  let bytes;
  try { bytes = await readBoundedBody(request); }
  catch { return respond({ error: "invalid_body" }, 400); }
  if (bytes === null) return respond({ error: "payload_too_large" }, 413);
  if (!await verifySignature(secret, bytes, signature)) return respond({ error: "unauthorized" }, 401);
  let payload;
  try { payload = JSON.parse(decoder.decode(bytes)); }
  catch { return respond({ error: "invalid_json" }, 400); }
  if (payload?.repository?.full_name !== REPO) return respond({ error: "forbidden" }, 403);
  const event = request.headers.get("x-github-event");
  if (event === "ping" && typeof payload.zen === "string" && payload.hook)
    return respond({ status: "pong" });
  if (event !== "push") return respond({ status: "ignored" });
  if (typeof payload.ref !== "string" || typeof payload.after !== "string" ||
      !/^[0-9a-f]{40}$/i.test(payload.after))
    return respond({ error: "invalid_push" }, 400);
  const scopes = pushScopes(payload);
  if (scopes?.length === 0) return respond({ status: "ignored" });
  try {
    const hub = hubStub(env);
    if (!hub) return respond({ error: "hub_unavailable" }, 503);
    // The delivery ID header is not signed. Deduplicate the authenticated body.
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      b => b.toString(16).padStart(2, "0")).join("");
    const status = await hub.publish(digest, scopes);
    if (status !== "accepted" && status !== "duplicate") throw new Error("invalid hub response");
    return respond({ status });
  } catch { return respond({ error: "hub_unavailable" }, 503); }
}
