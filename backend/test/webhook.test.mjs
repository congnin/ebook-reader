import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import worker from "../src/index.mjs";
import { verifySignature, MAX_BODY, pushScopes } from "../src/webhook.mjs";

const secret = "test-only-secret-with-at-least-32-characters";
const published = new Set();
const env = { GITHUB_WEBHOOK_SECRET: secret, READING_EVENT_HUB: {
  idFromName: x => x,
  get: () => ({ publish: async digest => {
    if (published.has(digest)) return "duplicate";
    published.add(digest); return "accepted";
  } }),
} };
const push = {
  repository: { full_name: "congnin/second-brain" },
  ref: "refs/heads/main", after: "a".repeat(40), size: 1,
  commits: [{ added: [], modified: ["01-Projects/My-Reading-Space/cloud-state-v1.json"], removed: [] }],
};
const sign = body => "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
function req(payload = push, opts = {}) {
  const body = opts.raw ?? JSON.stringify(payload);
  const headers = {
    "content-type": "application/json", "x-github-event": "push",
    "x-github-delivery": "12345678-1234-1234-1234-123456789abc",
    "x-hub-signature-256": sign(body), ...opts.headers,
  };
  return worker.fetch(new Request("https://example.test/webhook/github", {
    method: "POST", body, headers,
  }), opts.env ?? env);
}
async function expectStatus(response, code, body) {
  const res = await response;
  assert.equal(res.status, code);
  assert.deepEqual(await res.json(), body);
}
test("GitHub documented HMAC test vector", async () => {
  assert.equal(await verifySignature("It's a Secret to Everybody",
    new TextEncoder().encode("Hello, World!"),
    "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17"), true);
});
test("missing secret fails closed", () => expectStatus(req(push, { env: {} }), 503, { error: "webhook_unavailable" }));
test("short secret fails closed", () => expectStatus(req(push, { env: { GITHUB_WEBHOOK_SECRET: "short" } }), 503, { error: "webhook_unavailable" }));
test("missing signature rejected", () => expectStatus(req(push, { headers: { "x-hub-signature-256": "" } }), 401, { error: "unauthorized" }));
test("invalid signature rejected", () => expectStatus(req(push, { headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } }), 401, { error: "unauthorized" }));
test("tampered bytes rejected", () => expectStatus(req({ ...push, ref: "refs/heads/other" }, { headers: { "x-hub-signature-256": sign(JSON.stringify(push)) } }), 401, { error: "unauthorized" }));
test("signed invalid JSON rejected", () => expectStatus(req(push, { raw: "{" }), 400, { error: "invalid_json" }));
test("incorrect media type rejected", () => expectStatus(req(push, { headers: { "content-type": "text/plain" } }), 415, { error: "unsupported_media_type" }));
test("missing delivery ID rejected", () => expectStatus(req(push, { headers: { "x-github-delivery": "" } }), 400, { error: "invalid_delivery" }));
test("oversized streamed body rejected", () => expectStatus(req(push, { raw: "x".repeat(MAX_BODY + 1) }), 413, { error: "payload_too_large" }));
test("wrong repo rejected even if signed", () => expectStatus(req({ ...push, repository: { full_name: "example/other" } }), 403, { error: "forbidden" }));
test("valid ping", () => expectStatus(req({ repository: push.repository, zen: "Keep it simple", hook: {} }, { headers: { "x-github-event": "ping" } }), 200, { status: "pong" }));
test("unrelated event ignored", () => expectStatus(req(push, { headers: { "x-github-event": "issues" } }), 200, { status: "ignored" }));
test("valid push accepted; same signed body deduplicated even with a changed delivery ID", async () => {
  await expectStatus(req(), 200, { status: "accepted" });
  await expectStatus(req(push, { headers: { "x-github-delivery": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" } }), 200, { status: "duplicate" });
});
test("other branch ignored", () => expectStatus(req({ ...push, ref: "refs/heads/other" }), 200, { status: "ignored" }));
test("deleted branch ignored", () => expectStatus(req({ ...push, deleted: true }), 200, { status: "ignored" }));
test("unrelated complete push ignored", () => expectStatus(req({ ...push, commits: [{ added: [], modified: ["README.md"], removed: [] }] }), 200, { status: "ignored" }));
test("English result removal accepted", () => expectStatus(req({ ...push, commits: [{ added: [], modified: [], removed: ["03-Resources/English/reading-tutor/issue-1.json"] }] }), 200, { status: "accepted" }));
test("incomplete push accepted conservatively", () => expectStatus(req({ ...push, size: 2, commits: [{ added: [], modified: ["README.md"], removed: [] }] }), 200, { status: "accepted" }));
test("forced push accepted conservatively", () => expectStatus(req({ ...push, forced: true, commits: [{ added: [], modified: ["README.md"], removed: [] }] }), 200, { status: "accepted" }));
test("invalid push rejected", () => expectStatus(req({ ...push, after: "bad" }), 400, { error: "invalid_push" }));
test("GET cannot invoke webhook", async () => {
  const res = await worker.fetch(new Request("https://example.test/webhook/github"), env);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "POST");
});

test("missing hub fails safely", () => expectStatus(req(push, { env: { GITHUB_WEBHOOK_SECRET: secret } }), 503, { error: "hub_unavailable" }));

test("scoped hints contain no path, issue ID, or commit data", async () => {
  let sent;
  const env2 = {...env, READING_EVENT_HUB:{ idFromName:x=>x,get:()=>({
    publish:async(digest,scopes)=>{sent={digest,scopes};return "accepted"}
  }) }};
  const paths = ["03-Resources/English/reading-tutor/issue-12.json",
    "03-Resources/English/articles/index.json",
    "03-Resources/English/articles/synthetic.json",
    "03-Resources/Learning/index.json",
    "01-Projects/My-Reading-Space/cloud-state-v1.json", "README.md"];
  const payload={...push,commits:[{added:paths,modified:[],removed:[]}]};
  await expectStatus(req(payload,{env:env2}),200,{status:"accepted"});
  assert.deepEqual(sent.scopes,["metadata","translations","articles","learning"]);
  assert.match(sent.digest,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(sent).includes("issue-12"));
  assert.deepEqual(pushScopes({...push,commits:[{added:[],modified:paths.slice(0,1),removed:[]}]}),["translations"]);
  assert.deepEqual(pushScopes({...push,commits:[{added:[],modified:["03-Resources/English/README.md"],removed:[]}]}),[]);
  assert.equal(pushScopes({...payload,size:2}),null);
  assert.equal(pushScopes({...payload,commits:[{added:paths,modified:null,removed:[]}]}),null);
});

test("learning hint only for published catalog",()=>{assert.deepEqual(pushScopes({...push,commits:[{added:["03-Resources/Learning/index.json"],modified:[],removed:[]}]}),["learning"]);assert.deepEqual(pushScopes({...push,commits:[{added:["03-Resources/Learning/course/lesson.md"],modified:[],removed:[]}]}),[])});
