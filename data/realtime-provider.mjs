// Provider is an optional hint transport. It never reads/writes learning data.
export const EVENT_ORIGIN = "https://reading-space-api.congnc2406.workers.dev";
export const EVENT_PROTOCOL = "reading-space.v1";
export const READER_SECRET_KEY = "reader-event-secret-session-v1";
export const READER_LOCAL_KEY = "reader-event-secret-local-v1";
export const validReaderSecret = s => typeof s === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(s);
export const EVENT_SCOPES = Object.freeze(["metadata", "translations", "articles", "learning"]);
// A legacy/generic hint, unknown future scope or malformed scope triggers a
// conservative catch-up. An authenticated event never supplies actual data.
export function eventScopes(scopes) {
  return Array.isArray(scopes) && scopes.length > 0 && scopes.every(x => EVENT_SCOPES.includes(x))
    ? EVENT_SCOPES.filter(x => scopes.includes(x)) : [...EVENT_SCOPES];
}
export function pollInterval(ready) { return ready ? 300000 : 90000; }
export function reconnectDelay(failures, random = Math.random) {
  return Math.min(300000, Math.round(Math.min(300000, 2000 * 2 ** Math.min(10, Math.max(0, failures-1))) * (1 + Math.max(0, Math.min(1, random())) * .2)));
}
export function readReaderSecret(storage) {
  try { const s=storage.getItem(READER_SECRET_KEY); return validReaderSecret(s)?s:""; } catch { return ""; }
}
export function saveReaderSecret(storage, secret) {
  try { if (validReaderSecret(secret)) storage.setItem(READER_SECRET_KEY,secret);
    else storage.removeItem(READER_SECRET_KEY); return true; } catch { return false; }
}
// Credentials are separate from learning metadata and never included in a backup.
// A tab-specific choice wins over the remembered browser-profile credential.
export function loadReaderCredential(local, session) {
  const tab = readReaderSecret(session);
  if (tab) return {secret:tab, mode:"session"};
  try {
    const stored=local.getItem(READER_LOCAL_KEY);
    if(validReaderSecret(stored))return {secret:stored,mode:"local"};
  } catch {}
  return {secret:"",mode:"none"};
}
export function storeReaderCredential(local, session, secret, remember) {
  if(!validReaderSecret(secret))return {ok:false,mode:"memory"};
  // Remove the previous credential first, including the other storage mode.
  // Report failures explicitly: a stale credential could remain on disk.
  const cleared=forgetReaderCredential(local,session);
  if(!cleared)return {ok:false,mode:"memory"};
  if(remember){
    try{local.setItem(READER_LOCAL_KEY,secret);
      if(local.getItem(READER_LOCAL_KEY)===secret)return {ok:true,mode:"local"};}catch{}
  }
  if(saveReaderSecret(session,secret))return {ok:!remember,mode:"session"};
  return {ok:false,mode:"memory"};
}
export function forgetReaderCredential(local, session) {
  let ok=true;
  for(const [store,k] of [[local,READER_LOCAL_KEY],[session,READER_SECRET_KEY]]){
    try{store.removeItem(k);if(store.getItem(k)!==null)ok=false;}catch{ok=false;}
  }
  return ok;
}
// Hint latch: a notification received during a pull must survive that pull.
export class SyncHint {
  pending=false;
  mark(){this.pending=true;}
  consume(){const value=this.pending;this.pending=false;return value;}
  clear(){this.pending=false;}
}
export class RealtimeProvider {
  constructor({fetcher = (...args)=>fetch(...args), socket = (url,protocols)=>new WebSocket(url,protocols),
    setTimer = (...args)=>globalThis.setTimeout(...args), clearTimer = (...args)=>globalThis.clearTimeout(...args), random = Math.random,
    onStatus = ()=>{}, onHint = ()=>{}} = {}) {
    Object.assign(this,{fetcher,socket,setTimer,clearTimer,random,onStatus,onHint});
    this.state="off";this.secret="";this.generation=0;this.failures=0;
    this.enabled=false;this.authBlocked=false;this.timer=null;this.deadline=null;this.ws=null;this.abort=null;
  }
  get ready(){return this.state==="ready";}
  status(value){if(this.state!==value){this.state=value;this.onStatus(value);}}
  clearResources(){
    this.generation++;
    for(const k of ["timer","deadline"]){if(this[k]!==null)this.clearTimer(this[k]);this[k]=null;}
    if(this.abort){this.abort.abort();this.abort=null;}
    const ws=this.ws;this.ws=null;
    if(ws){ws.onopen=ws.onmessage=ws.onclose=ws.onerror=null;try{ws.close();}catch{}}
  }
  configure({secret="",active=false,retry=false}={}){
    const changed=secret!==this.secret;
    if(changed||retry)this.authBlocked=false;
    this.secret=validReaderSecret(secret)?secret:"";
    const enabled=!!active&&!!this.secret;
    if(!enabled){
      if(this.enabled||changed||this.state!=="off")this.clearResources();
      this.enabled=false;this.failures=0;this.status("off");return;
    }
    if(!changed&&!retry&&this.enabled)return;
    this.enabled=true;this.failures=0;this.clearResources();
    if(this.authBlocked){this.status("auth");return;}
    void this.connect();
  }
  fail(gen,blocked=false){
    if(gen!==this.generation||!this.enabled)return;
    this.clearResources();
    if(blocked){this.authBlocked=true;this.status("auth");return;}
    this.status("fallback");
    const delay=reconnectDelay(++this.failures,this.random),current=this.generation;
    this.timer=this.setTimer(()=>{this.timer=null;if(current===this.generation&&this.enabled)void this.connect();},delay);
  }
  armDeadline(gen,ms){if(this.deadline!==null)this.clearTimer(this.deadline);this.deadline=this.setTimer(()=>this.fail(gen),ms);}
  heartbeat(gen){
    if(gen!==this.generation||!this.ready)return;
    this.timer=this.setTimer(()=>{
      this.timer=null;if(gen!==this.generation||!this.ready)return;
      try{this.ws.send("ping");this.armDeadline(gen,15000);}catch{this.fail(gen);}
    },45000);
  }
  async connect(){
    if(!this.enabled)return;
    const gen=this.generation;this.status("connecting");
    const controller=new AbortController();this.abort=controller;this.armDeadline(gen,15000);
    try{
      const res=await this.fetcher(EVENT_ORIGIN+"/session",{method:"POST",
        headers:{Authorization:"Bearer "+this.secret},signal:controller.signal,
        cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
      if(gen!==this.generation)return;
      if(res.status===401||res.status===403){this.fail(gen,true);return;}
      if(!res.ok)throw Error("session unavailable");
      const {ticket}=await res.json();
      if(gen!==this.generation)return;
      if(typeof ticket!=="string"||!/^v1\.[0-9]{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(ticket))throw Error("invalid ticket");
      this.abort=null;this.armDeadline(gen,15000);
      const ws=this.socket(EVENT_ORIGIN.replace("https:","wss:")+"/ws",[EVENT_PROTOCOL,"ticket."+ticket]);this.ws=ws;
      ws.onopen=()=>{if(gen!==this.generation)return;if(ws.protocol!==EVENT_PROTOCOL)this.fail(gen);};
      ws.onclose=()=>this.fail(gen);ws.onerror=()=>this.fail(gen);
      ws.onmessage=event=>{
        if(gen!==this.generation||typeof event.data!=="string"||event.data.length>128)return;
        if(event.data==="pong"){
          if(this.ready&&this.deadline!==null){this.clearTimer(this.deadline);this.deadline=null;this.heartbeat(gen);}return;
        }
        let msg;try{msg=JSON.parse(event.data);}catch{return;}
        if(msg?.v!==1)return;
        if(msg.type==="ready"&&this.state==="connecting"&&ws.protocol===EVENT_PROTOCOL){
          this.clearTimer(this.deadline);this.deadline=null;this.failures=0;this.status("ready");
          this.onHint("catchup");this.heartbeat(gen);
        }else if(msg.type==="invalidate"&&this.ready)this.onHint("invalidate",eventScopes(msg.scopes));
      };
    }catch{this.fail(gen);}
  }
}
