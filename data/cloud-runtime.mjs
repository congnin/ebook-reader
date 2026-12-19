// Device-local sync scheduling only. The IndexedDB cloud replica is the durable
// outbox; these hints never contain notes, credentials, or authoritative data.
export const SYNC_RUNTIME_KEY='reader-cloud-runtime-v1';
const MAX_DELAY=5*60*1000;
const finite=x=>Number.isSafeInteger(x)&&x>=0;
const cleanHistory=x=>Array.isArray(x)?x.filter(e=>e&&finite(e.time)&&typeof e.message==='string'&&e.message.length<=160).slice(0,30).map(({time,message})=>({time,message})):[];
export function readSyncRuntime(storage){
 const fallback={pending:true,lastSuccess:0,failures:0,retryAt:0,blocked:null,history:[]};
 try{
  const v=JSON.parse(storage.getItem(SYNC_RUNTIME_KEY)||'null');
  if(!v||v.version!==1)return fallback;
  return {pending:v.pending!==false,lastSuccess:finite(v.lastSuccess)?v.lastSuccess:0,
   failures:finite(v.failures)?Math.min(v.failures,20):0,retryAt:finite(v.retryAt)?v.retryAt:0,
   blocked:['action','rate'].includes(v.blocked)?v.blocked:null,history:cleanHistory(v.history)};
 }catch{return fallback}
}
export function saveSyncRuntime(storage,state){
 try{storage.setItem(SYNC_RUNTIME_KEY,JSON.stringify({version:1,pending:!!state.pending,lastSuccess:state.lastSuccess,failures:state.failures,retryAt:state.retryAt,blocked:state.blocked,history:cleanHistory(state.history)}));return true}catch{return false}
}
export function retryDecision(error,state,now,random=Math.random){
 const status=error?.status;
 const rate=status===429||(status===403&&error.rateLimited===true);
 // Non-network local errors, invalid data, permission errors and exhausted
 // optimistic conflicts require explicit review; never retry blindly.
 const transient=error?.cloudNetwork===true||[408,425,500,502,503,504].includes(status);
 if(!rate&&!transient)return {failures:state.failures,blocked:'action',retryAt:0};
 const failures=Math.min(state.failures+1,20);
 const base=Math.min(MAX_DELAY,5000*2**Math.min(failures-1,10));
 const delay=Math.min(MAX_DELAY,Math.round(base*(1+Math.max(0,Math.min(1,random()))*.2)));
 const hint=finite(error?.retryAfterMs)?error.retryAfterMs:0;
 return {failures,blocked:rate?'rate':null,retryAt:now+Math.max(delay,hint,rate?60000:0)};
}
export function syncGate(state,{auto,manual=false,connected,online,now}){
 if(!connected)return 'disconnected';
 if(!online)return 'offline';
 if(!manual&&!auto)return 'disabled';
 if(state.blocked==='rate'&&now<state.retryAt)return 'backoff';
 if(!manual&&state.blocked==='action')return 'blocked';
 if(!manual&&now<state.retryAt)return 'backoff';
 return 'ready';
}
export function retryHint(headers,now){
 const raw=headers.get('Retry-After'),reset=headers.get('X-RateLimit-Reset');
 const remaining=headers.get('X-RateLimit-Remaining');
 let ms=0;
 if(raw!==null&&raw.trim()!==''){
  const seconds=Number(raw),time=Date.parse(raw);
  ms=Number.isFinite(seconds)?Math.max(0,seconds*1000):Number.isFinite(time)?Math.max(0,time-now):0;
 }
 if(remaining==='0'&&reset!==null&&Number.isFinite(Number(reset)))ms=Math.max(ms,Number(reset)*1000-now);
 return {rateLimited:remaining==='0'||raw!==null,retryAfterMs:Math.max(0,Math.ceil(ms))};
}
