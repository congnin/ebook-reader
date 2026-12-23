// Real local Workers runtime (synthetic credentials only).
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const WS = require("ws");
const base = "http://127.0.0.1:8787";
const origin = "https://congnin.github.io";
const reader = "local_test_reader_secret_0123456789abcdef";
const webhook = "local_test_webhook_secret_0123456789abcdef";
const protocol = "reading-space.v1";
const sockets = [];
async function connect() {
  const res=await fetch(base+"/session",{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+reader}});
  assert.equal(res.status,200);
  const {ticket}=await res.json();
  const ws=new WS(base.replace("http","ws")+"/ws",[protocol,"ticket."+ticket],{origin,handshakeTimeout:5000});
  sockets.push(ws);
  const queue=[];
  ws.on("message",m=>queue.push(m.toString()));
  await new Promise((resolve,reject)=>{ws.once("open",resolve);ws.once("error",reject);});
  assert.equal(ws.protocol,protocol);
  return {ws,queue};
}
async function next(client) {
  for(let i=0;i<50;i++){if(client.queue.length)return JSON.parse(client.queue.shift());await new Promise(r=>setTimeout(r,100));}
  throw Error("missing websocket message");
}
const push={repository:{full_name:"congnin/second-brain"},ref:"refs/heads/main",after:"a".repeat(40),size:1,commits:[{added:[],modified:["01-Projects/My-Reading-Space/cloud-state-v1.json"],removed:[]}]};
async function publish(payload,delivery="12345678-1234-1234-1234-123456789abc"){
  const body=JSON.stringify(payload);
  const res=await fetch(base+"/webhook/github",{method:"POST",body,headers:{
    "content-type":"application/json","x-github-event":"push","x-github-delivery":delivery,
    "x-hub-signature-256":"sha256="+createHmac("sha256",webhook).update(body).digest("hex"),
  }});
  assert.equal(res.status,200);
  return (await res.json()).status;
}
try {
  const health=await (await fetch(base+"/health")).json();
  assert.equal(health.phase,"6.6");assert.equal(health.realtime,true);
  assert.equal((await fetch(base+"/session",{method:"POST",headers:{Origin:origin}})).status,401);
  const a=await connect(), b=await connect();
  assert.deepEqual(await next(a),{type:"ready",v:1});
  assert.deepEqual(await next(b),{type:"ready",v:1});
  assert.equal(await publish(push),"accepted");
  for(const c of [a,b])assert.deepEqual(await next(c),{type:"invalidate",v:1,scopes:["metadata"]});
  assert.equal(await publish(push,"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"),"duplicate");
  assert.equal(await publish({...push,commits:[{added:[],modified:["README.md"],removed:[]}]}),"ignored");
  const result={...push,after:"b".repeat(40),commits:[{added:["03-Resources/English/reading-tutor/issue-42.json"],modified:[],removed:[]}]};
  assert.equal(await publish(result),"accepted");
  for(const c of [a,b])assert.deepEqual(await next(c),{type:"invalidate",v:1,scopes:["translations"]});
  const learning={...push,after:"c".repeat(40),commits:[{added:["03-Resources/Learning/index.json"],modified:[],removed:[]}]};
  assert.equal(await publish(learning),"accepted");
  for(const c of [a,b])assert.deepEqual(await next(c),{type:"invalidate",v:1,scopes:["learning"]});
  assert.equal(await publish({...result,size:2}),"accepted");
  for(const c of [a,b])assert.deepEqual(await next(c),{type:"invalidate",v:1});
  await new Promise(r=>setTimeout(r,300));
  assert.equal(a.queue.length,0);assert.equal(b.queue.length,0);
  console.log("Local Workers integration: signed webhook → durable dedup → two authenticated WebSockets passed");
}finally{for(const ws of sockets)ws.terminate();}
