import { SYNC_RUNTIME_KEY, readSyncRuntime, saveSyncRuntime, retryDecision, syncGate, retryHint } from './cloud-runtime.mjs?v=1';
const check=(x,msg)=>{if(!x)throw Error(msg)};
const fake=()=>{const rows=new Map();return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v)}};
const now=1000000,zero=()=>0;
export async function runCloudRuntimeTests(){
 const names=[],test=(name,fn)=>{fn();names.push(name)};
 const base=readSyncRuntime(fake()),options={auto:true,connected:true,online:true,now};
 test('First launch requires a cloud check',()=>check(base.pending&&base.lastSuccess===0,'false sync confirmation'));
 test('Queue hints, retry and history survive reload',()=>{const s=fake(),v={...base,lastSuccess:now,failures:2,retryAt:now+10000,history:[{time:now,message:'Synced'}]};check(saveSyncRuntime(s,v),'save failed');const r=readSyncRuntime(s);check(r.pending&&r.retryAt===v.retryAt&&r.history[0].message==='Synced','lost hints')});
 test('Malformed storage is safe',()=>{const s=fake();s.setItem(SYNC_RUNTIME_KEY,'invalid JSON');check(readSyncRuntime(s).pending,'bad fallback')});
 test('Storage quota failure is nonfatal',()=>check(!saveSyncRuntime({setItem(){throw Error('quota')}},base),'false success'));
 test('Backoff doubles then caps at five minutes',()=>{let v=base;for(const delay of [5000,10000,20000,40000,80000,160000,300000,300000]){v=retryDecision({cloudNetwork:true},v,now,zero);check(v.retryAt===now+delay,'bad delay')}});
 test('Server errors are retryable',()=>check(retryDecision({status:503},base,now,zero).retryAt===now+5000,'no retry'));
 test('Authorization and local failures pause automatic sync',()=>{for(const err of [{status:401},{status:403},{status:404},{status:409},Error('invalid local record')])check(retryDecision(err,base,now,zero).blocked==='action','unsafe retry')});
 test('Rate limit honors server delay even on manual retry',()=>{const v=retryDecision({status:429,retryAfterMs:120000},base,now,zero);check(v.retryAt===now+120000&&syncGate(v,{...options,manual:true})==='backoff','rate limit ignored')});
 test('403 with rate evidence is treated as rate limit',()=>check(retryDecision({status:403,rateLimited:true},base,now,zero).retryAt===now+60000,'rate evidence ignored'));
 test('Rate reset and Retry-After parsed',()=>{const values={'Retry-After':'20','X-RateLimit-Reset':String(now/1000+90),'X-RateLimit-Remaining':'0'};const h=retryHint({get:k=>values[k]??null},now);check(h.rateLimited&&h.retryAfterMs===90000,'header ignored')});
 test('Offline, disabled and disconnected gates',()=>{check(syncGate(base,{...options,online:false})==='offline','offline ignored');check(syncGate(base,{...options,auto:false})==='disabled','auto ignored');check(syncGate(base,{...options,connected:false})==='disconnected','token ignored')});
 test('Automatic triggers cannot bypass delay or pause',()=>{const v={...base,retryAt:now+1000};check(syncGate(v,options)==='backoff'&&syncGate(v,{...options,now:now+1000})==='ready','delay bypass');check(syncGate({...base,blocked:'action'},options)==='blocked','pause bypass')});
 test('Manual retry may override transient delay or action pause',()=>{check(syncGate({...base,retryAt:now+1000},{...options,manual:true,auto:false})==='ready','manual retry disallowed');check(syncGate({...base,blocked:'action'},{...options,manual:true})==='ready','manual recovery blocked')});
 test('History bounded and contains no extra properties',()=>{const s=fake();saveSyncRuntime(s,{...base,token:'secret',history:Array.from({length:45},(_,i)=>({time:i,message:'event'}))});check(readSyncRuntime(s).history.length===30&&!s.getItem(SYNC_RUNTIME_KEY).includes('secret'),'history or credential leakage')});
 return names.length+' runtime tests passed\n'+names.map(x=>'✓ '+x).join('\n');
}
if(globalThis.process?.argv?.[1]?.endsWith('cloud-runtime.test.mjs'))console.log(await runCloudRuntimeTests());
