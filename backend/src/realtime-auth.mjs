// A separate reader-only credential; never use the GitHub PAT or webhook secret.
export const ORIGIN = "https://congnin.github.io";
export const PROTOCOL = "reading-space.v1";
export const TICKET_SECONDS = 60;
export const LEASE_MS = 6 * 60 * 60 * 1000;
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const unhex = value => Uint8Array.from(value.match(/../g), x => parseInt(x, 16));
export const validSecret = s => typeof s === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(s);
async function key(secret, usage) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usage);
}
export async function equalSecret(expected, actual) {
  if (!validSecret(expected) || !validSecret(actual)) return false;
  const message = encoder.encode("reading-space/reader-auth/v1");
  const proof = await crypto.subtle.sign("HMAC", await key(actual, ["sign"]), message);
  return crypto.subtle.verify("HMAC", await key(expected, ["verify"]), proof, message);
}
// Credential generation fingerprint is internal only. A rotated or removed
// reader secret invalidates attachments on their next operation.
export async function readerEpoch(secret) {
  if (!validSecret(secret)) return null;
  return hex(await crypto.subtle.sign("HMAC", await key(secret, ["sign"]),
    encoder.encode("reading-space/socket-generation/v1")));
}
export async function issueTicket(secret, now = Date.now()) {
  const exp = Math.floor(now / 1000) + TICKET_SECONDS;
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const body = "v1." + exp + "." + nonce;
  const sig = await crypto.subtle.sign("HMAC", await key(secret, ["sign"]),
    encoder.encode("reading-space/ws-ticket/" + ORIGIN + "/" + body));
  return body + "." + hex(sig);
}
export async function verifyTicket(secret, ticket, now = Date.now()) {
  if (!validSecret(secret) || typeof ticket !== "string") return false;
  const m = /^v1\.([0-9]{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(ticket);
  if (!m) return false;
  const current = Math.floor(now / 1000), exp = Number(m[1]);
  if (exp <= current || exp > current + TICKET_SECONDS) return false;
  return crypto.subtle.verify("HMAC", await key(secret, ["verify"]), unhex(m[3]),
    encoder.encode("reading-space/ws-ticket/" + ORIGIN + "/v1." + m[1] + "." + m[2]));
}
export function hubStub(env) {
  if (!env?.READING_EVENT_HUB) return null;
  return env.READING_EVENT_HUB.get(env.READING_EVENT_HUB.idFromName("reader-v1"));
}
export async function handleRealtime(request, env, respond) {
  const path = new URL(request.url).pathname;
  if (request.headers.get("origin") !== ORIGIN) return respond({ error: "forbidden" }, 403);
  const cors = { "Access-Control-Allow-Origin": ORIGIN, "Vary": "Origin" };
  if (path === "/session" && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      ...cors, "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization", "Access-Control-Max-Age": "600",
      "Cache-Control": "no-store",
    } });
  }
  const secret = env?.READER_EVENT_SECRET;
  if (!validSecret(secret) || secret === env?.GITHUB_WEBHOOK_SECRET || !hubStub(env))
    return respond({ error: "realtime_unavailable" }, 503, cors);
  if (path === "/session") {
    if (new URL(request.url).search) return respond({ error: "invalid_request" }, 400, cors);
    if (request.method !== "POST") return respond({ error: "method_not_allowed" }, 405, { ...cors, Allow: "POST, OPTIONS" });
    const bearer = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get("authorization") || "");
    if (!bearer || !await equalSecret(secret, bearer[1]))
      return respond({ error: "unauthorized" }, 401, cors);
    return respond({ ticket: await issueTicket(secret), expiresIn: TICKET_SECONDS }, 200, cors);
  }
  if (request.method !== "GET") return respond({ error: "method_not_allowed" }, 405, { Allow: "GET" });
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket")
    return respond({ error: "upgrade_required" }, 426);
  if (new URL(request.url).search) return respond({ error: "invalid_request" }, 400);
  const protocols = (request.headers.get("sec-websocket-protocol") || "").split(",").map(s => s.trim());
  if (protocols.length !== 2 || protocols[0] !== PROTOCOL ||
      !protocols[1].startsWith("ticket.") || !await verifyTicket(secret, protocols[1].slice(7)))
    return respond({ error: "unauthorized" }, 401);
  // Only this Worker can reach the DO binding. Do not forward credentials.
  const headers = new Headers({ Upgrade: "websocket", "Sec-WebSocket-Protocol": PROTOCOL,
    "X-Reader-Epoch": await readerEpoch(secret) });
  return hubStub(env).fetch(new Request("https://hub.internal/connect", { headers }));
}
