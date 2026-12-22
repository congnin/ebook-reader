import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";

const request = (path, method = "GET") =>
  worker.fetch(new Request("https://example.test" + path, { method }));

test("health reports service and phase without private information", async () => {
  for (const path of ["/", "/health"]) {
    const res = await request(path);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      service: "reading-space-api", status: "ok", phase: "6.1", realtime: false,
    });
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
});
test("HEAD returns no body", async () => {
  const res = await request("/health", "HEAD");
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "");
});
test("unknown paths are rejected", async () => {
  assert.equal((await request("/webhook/github", "POST")).status, 404);
});
test("unsupported methods are rejected", async () => {
  const res = await request("/health", "POST");
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD");
});
