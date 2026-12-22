import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.mjs";
import { ORIGIN, PROTOCOL, issueTicket, verifyTicket, equalSecret, readerEpoch } from "../src/realtime-auth.mjs";
import { DigestWindow, MAX_DIGESTS, broadcast, activeSockets } from "../src/event-hub-core.mjs";
const secret = "local_test_reader_secret_0123456789abcdef";
const other = "local_test_webhook_secret_0123456789abcdef";
const env = { READER_EVENT_SECRET: secret, GITHUB_WEBHOOK_SECRET: other,
  READING_EVENT_HUB: { idFromName: n => n, get: () => ({ fetch: r => {
    assert.equal(r.headers.get("authorization"), null);
    assert.equal(r.headers.get("sec-websocket-protocol"), PROTOCOL);
    return new Response("mock hub");
  } }) } };
const at = 1800000000000;
const call = (path, method, headers = {}, e = env) => worker.fetch(
  new Request("https://example.test" + path, { method, headers: { Origin: ORIGIN, ...headers } }), e);
test("reader secret comparison", async () => {
  assert.equal(await equalSecret(secret, secret), true);
  assert.equal(await equalSecret(secret, other), false);
  assert.equal(await equalSecret(secret, "short"), false);
});
test("tickets expire, cannot be altered or signed with the other secret", async () => {
  const t = await issueTicket(secret, at);
  assert.equal(await verifyTicket(secret, t, at), true);
  assert.equal(await verifyTicket(secret, t, at + 60000), false);
  assert.equal(await verifyTicket(secret, t, at - 1000), false);
  assert.equal(await verifyTicket(other, t, at), false);
  assert.equal(await verifyTicket(secret, t.slice(0,-1) + (t.endsWith("a") ? "b" : "a"), at), false);
});
test("session fails closed without a separate configured secret", async () => {
  for (const e of [{}, {...env, READER_EVENT_SECRET: other}]) {
    assert.equal((await call("/session","POST",{},e)).status,503);
  }
});
test("wrong origin, missing or wrong authorization denied", async () => {
  assert.equal((await call("/session","POST",{ Origin:"https://evil.test", Authorization:"Bearer "+secret })).status,403);
  assert.equal((await call("/session","POST")).status,401);
  assert.equal((await call("/session","POST",{Authorization:"Bearer "+other})).status,401);
});
test("session issues a short-lived ticket; exact origin CORS", async () => {
  const res=await call("/session","POST",{Authorization:"Bearer "+secret});
  assert.equal(res.status,200);
  assert.equal(res.headers.get("access-control-allow-origin"),ORIGIN);
  assert.equal(res.headers.get("cache-control"),"no-store");
  const body=await res.json();
  assert.equal(body.expiresIn,60);
  assert.equal(await verifyTicket(secret,body.ticket),true);
  assert.equal((await call("/session?secret=not-allowed","POST",{Authorization:"Bearer "+secret})).status,400);
  assert.equal((await call("/session","OPTIONS")).status,204);
});
test("WebSocket requires valid upgrade, ticket and no query credentials",async()=>{
  const t=await issueTicket(secret);
  const headers={Upgrade:"websocket","Sec-WebSocket-Protocol":PROTOCOL+", ticket."+t};
  assert.equal((await call("/ws","GET")).status,426);
  assert.equal((await call("/ws","GET",{Upgrade:"websocket"})).status,401);
  assert.equal((await call("/ws?ticket=x","GET",headers)).status,400);
  assert.equal((await call("/ws","GET",{...headers,Origin:"https://evil.test"})).status,403);
  assert.equal(await (await call("/ws","GET",headers)).text(),"mock hub");
});
test("SQLite digest window survives re-instantiation and stays bounded",()=>{
  const db=new DatabaseSync(":memory:");
  const storage={
    sql:{exec:(sql,...args)=>({toArray:()=>db.prepare(sql).all(...args)})},
    transactionSync:fn=>{db.exec("BEGIN");try{const r=fn();db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}},
  };
  // Cloudflare executes SQL eagerly even if no cursor is consumed.
  storage.sql.exec=(sql,...args)=>{const rows=db.prepare(sql).all(...args);return {toArray:()=>rows};};
  const d=n=>n.toString(16).padStart(64,"0");
  let win=new DigestWindow(storage);
  assert.equal(win.accept(d(0)),true);
  win=new DigestWindow(storage);
  assert.equal(win.accept(d(0)),false);
  for(let n=1;n<=MAX_DIGESTS;n++) assert.equal(win.accept(d(n)),true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM deliveries").get().n,MAX_DIGESTS);
  assert.equal(win.accept(d(MAX_DIGESTS)),false);
  assert.equal(win.accept(d(0)),true);
  assert.throws(()=>win.accept("bad"));
  db.close();
});
test("broadcast only generic invalidation to valid sessions",()=>{
  const make=(expires,fail=false)=>({messages:[],closed:[],deserializeAttachment:()=>({expires}),send(m){if(fail)throw Error();this.messages.push(m);},close(...a){this.closed.push(a);}});
  const a=make(at+1),b=make(at),c=make(at+1,true);
  assert.equal(broadcast([a,b,c],at),1);
  assert.deepEqual(a.messages,['{"type":"invalidate","v":1}']);
  assert.equal(b.closed[0][0],1008);
  assert.equal(c.closed[0][0],1011);
  assert.equal(activeSockets([b],at).length,0);
});

test("rotated or removed reader credential revokes existing socket attachments", async () => {
  const epoch=await readerEpoch(secret), replacement=await readerEpoch(other);
  assert.match(epoch,/^[a-f0-9]{64}$/);
  assert.notEqual(epoch,replacement);
  assert.equal(await readerEpoch(""),null);
  const make=e=>({messages:[],closed:[],deserializeAttachment:()=>({expires:at+10,epoch:e}),send(m){this.messages.push(JSON.parse(m))},close(...a){this.closed.push(a)}});
  const old=make(epoch), current=make(replacement), legacy=make(undefined);
  assert.equal(broadcast([old,current,legacy],at,["translations"],replacement),1);
  assert.deepEqual(current.messages,[{type:"invalidate",v:1,scopes:["translations"]}]);
  assert.equal(old.closed[0][0],1008);assert.equal(legacy.closed[0][0],1008);
  assert.equal(broadcast([current],at,["articles"],null),0);
  assert.equal(current.closed[0][0],1008);
});
test("unknown scope cannot leak arbitrary fields",()=>{
  const socket={deserializeAttachment:()=>({expires:at+1}),send(m){assert.deepEqual(JSON.parse(m),{type:"invalidate",v:1})}};
  assert.equal(broadcast([socket],at,["issue-42.json"]),1);
});
